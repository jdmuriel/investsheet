# Diseño

Diseño técnico de la herramienta descrita en la [especificación](especificacion.md). **Estado: describe la aplicación en producción** (fases 1 y 2, y la selección de la 3; esquema en la migración 12). Lo que aún no existe va marcado como *pendiente*, con su tarea de [plan.md](plan.md), que es donde se sigue el avance. Las decisiones tomadas sobre la migración están en [§10](#10-cuestiones-abiertas).

## 1. Resumen

Una única aplicación web, desplegada como un contenedor en Fly.io, que se para sola cuando no se usa. Los datos viven en un fichero SQLite sobre un volumen persistente. Todo lo calculable (saldos, posiciones, coste, métricas) se recalcula a partir de las operaciones en cada consulta; no hay tablas de acumulados que puedan desincronizarse.

```
Navegador (Chromebook / Android, PWA)      Asistentes (Claude)
        │ HTTPS  invest.jdmuriel.com              │ /api/v1 (token) · /mcp (OAuth)
        ▼                                         ▼
Proxy de Fly ── arranca la máquina con la primera petición, la para al quedar inactiva
        ▼
Aplicación (SvelteKit + Node)
  ├─ pantallas (src/routes)
  ├─ API para asistentes y servidor MCP
  ├─ motor de cálculo (funciones puras sobre la lista de operaciones)
  └─ SQLite en /data (volumen de Fly)
        │
        ├─► Hoja de Google publicada como CSV ─ precios
        ├─► BCE ─ tipos de cambio oficiales
        ├─► Google ─ inicio de sesión
        ├─► MyInvestor ─ movimientos, a petición (importación)
        └─► Google Cloud Storage ─ copia externa (pendiente, 1.11)
```

El código se reparte en tres capas, y las dependencias van siempre hacia abajo:

| Capa | Carpeta | Qué hace |
|---|---|---|
| Rutas | `src/routes/` | Solo leen, llaman al motor y pintan; las acciones de formulario validan y llaman a la capa de servidor |
| Servidor | `src/lib/server/` | Base de datos y migraciones, lectura y escritura de cada entidad, precios y cambios, autenticación, OAuth, API y copias |
| Motor | `src/lib/engine/` | Cálculo puro, sin base de datos ni red, con pruebas |

Los componentes compartidos están en `src/lib/components/`, el formato de números y fechas en `src/lib/format.ts`, y el servidor MCP en `src/lib/mcp/`.

## 2. Tecnología

| Pieza | Elección | Motivo |
|---|---|---|
| Lenguaje | TypeScript, en interfaz y servidor | Un solo lenguaje y un solo proyecto |
| Framework | SvelteKit con adaptador Node | Páginas renderizadas en servidor, formularios sencillos, poco código de cliente |
| Base de datos | SQLite con el módulo integrado de Node (`node:sqlite`) y migraciones SQL propias | Un fichero; sin dependencias nativas que compilar; sobra para un usuario |
| Decimales | Enteros: céntimos para importes y millonésimas para acciones | Evitar errores de coma flotante sin añadir dependencias |
| Hoja de cálculo | ExcelJS | Importar la hoja antigua y generar la exportación de validación |
| Gráficos | SVG dibujado en componentes Svelte propios (`PriceChart`, `CumulativeChart`, …) | Pocos gráficos y muy concretos; sin dependencias y con el mismo formato de números que el resto |
| Pruebas | Vitest (motor, servidor, API y MCP). Sin pruebas de extremo a extremo (1.16, cancelada) | |
| Contenedor | Imagen Node *slim* de varias etapas, con la última LTS (26) | Imagen pequeña: se paga por GB mientras la máquina está parada |

La aplicación es instalable (`static/manifest.webmanifest`, iconos en `static/`) pero **no funciona sin conexión**: sin servidor no hay datos. No lleva *service worker*: Chrome ya no lo exige para instalar y así nunca se muestran datos de una caché antigua. Los ficheros de `static/` se sirven antes de comprobar la sesión, porque el navegador pide el manifiesto sin *cookies*. Los PNG se generan a partir de `icon.svg` e `icon-maskable.svg` (la versión «maskable» deja el dibujo dentro de la zona segura, el 80 % central).

## 3. Modelo de datos

Importes en **céntimos enteros** de su moneda. Cantidades, precios y tipos de cambio como **texto decimal** (hay precios con 5 decimales, cambios con 9 y factores de *split* fraccionarios). Fechas como `AAAA-MM-DD`.

```
portfolio(id, name)
account(id, portfolio_id, code, name, broker, currency, sort_order, closed, foreign_broker)
security(id, ticker, price_ticker, name, country, currency, sector, supersector,
         zone, tier, wht_source_pct, wht_dest_pct, reinvest, active,
         target_price, dividend_estimate)

operation(id, portfolio_id, date, seq, type, account_id, security_id,
          quantity, price, currency, fx_rate,             -- datos informativos
          amount_local, tax_local, wht_source_local, wht_dest_local, fees_local,
          gross_eur, tax_eur, fees_eur,                   -- contravalor guardado
          capital_in_eur, capital_out_eur, purchase_eur,
          description, notes, source, legacy_ref, input_json, created_at, updated_at)
cash_leg(operation_id, account_id, amount)                -- efecto en efectivo
position_leg(operation_id, security_id, kind, shares, cost_eur, reduced_cost_eur,
             proceeds_eur, to_security_id)                -- efecto en la posición

reconciliation(id, account_id, date, real_balance, computed_balance, notes, created_at)
goal(portfolio_id, year, metric, amount_eur, note)
setting(key, value)
audit_log(id, at, entity, entity_id, action, before_json, after_json)
```

Fase 2 (migración 6):

```
price(security_id, date, price, currency, source)          -- source: sheet | manual | legacy
fx_rate(currency, date, rate, source)                      -- unidades de la moneda por euro; source: ecb | legacy
dividend_schedule(security_id, valid_from, currency, months_json)   -- 12 importes por acción, enero a diciembre
dividend_change(id, security_id, date, old_annual, new_annual, currency, fx_rate, url, note)
```

Los precios y dividendos de valores que cotizan en peniques se guardan en libras. Las acciones y el efecto en euros de un cambio de dividendo no se guardan: se calculan por cartera con las acciones que había en la fecha.

Fase 3, selección mensual (migración 8):

```
portfolio_security(portfolio_id, security_id, sort_order)         -- orden por defecto en el cuadro
selection_entry(portfolio_id, security_id, position)             -- la lista sale de zona y tier
selection_review(id, portfolio_id, date, proposals, choice, source, created_at)
selection_review_item(review_id, security_id, list, position, price, currency)
```

Los parámetros de la selección (máximos por *tier* y umbrales) van en `setting`.

Importación de extractos (migración 12; [myinvestor.md](myinvestor.md)): `operation.external_ref` (referencia única del movimiento importado) y `security.isin` (único). La revisión de una importación de MyInvestor en curso (migración 15) se guarda en `import_review(id, snapshot_json, account_id, per_share_json, updated_at)`, por sesión de importación.

Servidor de autorización del conector MCP (migración 10; §7):

```
oauth_client(id, name, redirect_uris, created_at)                 -- registro dinámico
oauth_code(hash, client_id, redirect_uri, code_challenge, expires_at)
oauth_grant(id, client_id, created_at, last_used_at)              -- se revoca en Ajustes → Conectores
oauth_token(hash, grant_id, kind, expires_at)                     -- kind: access | refresh
```

**Migraciones** (`src/lib/server/migrations.ts`). Se aplican al abrir la base, cada una en su transacción, y la versión aplicada se guarda en `PRAGMA user_version`. Una migración ya desplegada no se modifica: cualquier cambio va en otra nueva.

| Nº | Contenido |
|---|---|
| 1 | Esquema de la fase 1 |
| 2 | `operation.input_json` |
| 3 | La prima de las opciones pasa a ser renta del año, con tipos genéricos de compra y venta de opción |
| 4 | `reconciliation` |
| 5 | Borra tres «valores» que eran totales numéricos de la hoja |
| 6 | Precios, cambios y calendario y cambios de dividendo |
| 7 | Corrige cinco compras importadas con un lote duplicado |
| 8 | Orden del cuadro, precio objetivo, dividendo estimado y selección mensual |
| 9 | `account.foreign_broker`: el broker extranjero no retiene en destino |
| 10 | Tablas OAuth |
| 11 | Devuelve a su día los precios de la hoja guardados con la fecha al revés (mes/día leído como día/mes) |
| 12 | `operation.external_ref` y `security.isin`, para la importación de extractos |
| 13 | El dividendo estimado de cada valor con calendario pasa a ser la suma de su calendario vigente |
| 14 | `goal.note`, comentario de cada objetivo |
| 15 | `import_review`: la revisión de una importación de MyInvestor sobrevive a la parada de la máquina |

Puntos de diseño:

- **Orden**: las operaciones se ordenan por `(date, seq)`. `seq` se asigna al final del día al crearla y se puede cambiar a mano; por eso se pueden introducir en cualquier orden.
- **Operación = cabecera + efectos**: cada operación guarda sus efectos como filas aparte. Un `cash_leg` es un movimiento de efectivo en una cuenta (un cambio de divisa o un traspaso tienen dos). Un `position_leg` es un efecto sobre un valor, de cuatro clases: `buy` (lote nuevo), `sell` (baja por FIFO), `adjust` (reparto de acciones o coste entre los lotes vivos: liberadas, *splits*, derechos, primas) y `convert` (los lotes pasan a otro valor). El formulario de cada tipo de operación genera sus efectos, que quedan guardados y son editables; el motor solo entiende efectos, no tipos. El coste que **sale** en una venta no se guarda: lo calcula el motor (§4.2).
- **Contravalor en euros guardado**, no recalculado: es el que se usó al registrar la operación.
- **Calendario de dividendos versionado** por `valid_from`: cada cambio de dividendo crea una versión nueva y conserva las anteriores, de modo que el PADI de una fecha pasada se puede reconstruir. El dividendo anual estimado del valor (`dividend_estimate`) se recalcula con cada cambio del calendario: es la suma de la última versión, en la moneda del valor (`syncDividendEstimate`). Ni uno ni otro incluyen extraordinarios.
- **Campos del formulario guardados** (`input_json`): las operaciones dadas de alta en la aplicación conservan lo tecleado, para reeditarlas y regenerar sus efectos. Las importadas no lo tienen y conservan sus efectos al editarlas, salvo que se pida recalcularlos.
- **Registro de auditoría**: cada alta, edición o borrado guarda el antes y el después, para poder deshacer un error.

## 4. Motor de cálculo

Un módulo sin dependencias de base de datos ni de red: recibe la lista ordenada de operaciones de una cartera y devuelve, para cada operación, el estado acumulado tras ella.

```
estado = {
  efectivo por cuenta,
  capital aportado,
  resultado acumulado del año,
  por valor: { lotes de compra (fecha, acciones, coste, coste reducido),
               acciones, coste y coste reducido como suma de los lotes,
               dividendos brutos cobrados, cobrado desde la última compra,
               plusvalía realizada }
}
```

De ese recorrido salen el listado de movimientos (RF-07), el estado a cualquier fecha (RF-10 a RF-14), las métricas anuales (RF-25) y la base del cuadro de cartera. Con unos pocos miles de operaciones el recorrido completo tarda milisegundos, así que se repite en cada petición, sin caché.

Módulos del motor (`src/lib/engine/`):

| Módulo | Contenido |
|---|---|
| `engine.ts`, `types.ts` | Recorrido de las operaciones, lotes y FIFO; tipos y unidades (céntimos, millonésimas) |
| `operations.ts`, `form.ts` | Efectos de cada tipo de operación a partir del formulario; los usan igual el servidor y la vista previa del navegador |
| `check.ts` | Validación de un cambio en el registro: recalcula con y sin él y da errores (vender acciones que no hay) o avisos (saldo negativo) |
| `portfolio.ts`, `market.ts` | Cuadro de cartera; interpretación de las fuentes de precios y cambios |
| `dividends.ts`, `history.ts`, `growth.ts` | Cambios de dividendo; historial de cobros por mes, año y valor; crecimiento anual repartido entre orgánico, compras y ventas del año y del anterior y tipo de cambio |
| `goals.ts`, `selection.ts` | Objetivos anuales; selección mensual y series de precios |
| `log-export.ts` | Registro con la disposición de la solapa `Log` y sus diferencias con la hoja |
| `portfolio-export.ts` | Cuadro de cartera con la disposición de `Control cartera` y sus diferencias con la hoja |
| `myinvestor.ts` | Operaciones propuestas a partir de lo descargado de MyInvestor ([myinvestor.md](myinvestor.md)) |

### 4.1 Efecto de cada tipo de operación

| Tipo | Efectivo | Acciones | Coste | Coste reducido | Resultado |
|---|---|---|---|---|---|
| Compra | − importe − gastos | + cantidad | + importe + gastos | + importe + gastos | − gastos |
| Venta | + importe − gastos | − cantidad | − coste FIFO de lo vendido | − coste reducido FIFO de lo vendido | − gastos |
| Dividendo, interés, promoción | + bruto − retenciones − gastos | | | | + neto |
| Devolución de prima | + importe | | | − importe | + importe |
| Aportación / retirada | ± importe | | | | (capital ±) |
| Traspaso | − en origen, + en destino | | | | |
| Cambio de divisa | − en una cuenta, + en otra | | | | − gastos |
| Gasto o comisión | − importe | | | | − importe |
| Compra de derechos | − importe − gastos | | + importe + gastos | + importe + gastos | − gastos |
| Venta de derechos sin retención | + bruto − gastos | | | − bruto | + neto |
| Venta de derechos con retención | + bruto − retención − gastos | | | | + neto |
| Conversión de derechos, ampliación liberada | | + cantidad, repartida entre los lotes | | | |
| Traspaso de valores entre cuentas | | sin cambio | sin cambio | sin cambio | − gastos |
| *Split* / contrasplit | | × factor | | | |
| *Spin-off* | + picos, si los hay | + en el valor nuevo | reparto manual | reparto manual | + picos |
| Conversión de ticker | | pasa al valor nuevo | pasa al valor nuevo | pasa al valor nuevo | |
| Venta / compra de opción (*put* o *call*) | ± prima − gastos | | | | ± prima − gastos |
| Pérdidas / compensación de fondos | ± importe | | | | ± importe |

La prima de una opción es renta del año al cobrarla o pagarla; la hoja la anotaba como compra. Un vencimiento sin ejercer no se anota, un cierre anticipado es la operación contraria y un ejercicio es una compra o venta normal al precio de ejercicio. Los gastos de una compra forman parte del coste del lote y, además, restan del resultado del año: así lo hace la hoja. Esta tabla reproduce lo observado en ella. La migración la valida: si el motor no da los mismos saldos y posiciones que la hoja a cierre de cada año, la regla está mal.

### 4.2 Lotes y FIFO

El coste de un valor es la suma del coste de sus **lotes** vivos; el precio medio es ese coste dividido por las acciones. Son dos magnitudes distintas que salen de los mismos lotes.

- Cada compra crea un lote con su fecha, acciones y coste original.
- Una venta consume los lotes **más antiguos primero**. El coste que sale es el de las acciones consumidas; lo que queda conserva su coste original.
- FIFO se aplica por valor dentro de cada cartera, sin distinguir la cuenta o el broker donde estén las acciones.
- Las acciones recibidas sin desembolso (ampliación liberada, conversión de derechos) se reparten entre los lotes existentes en proporción a sus acciones: cada lote tiene más acciones con el mismo coste. Si se compraron derechos para completar la suscripción, su importe se añade al coste de esos lotes.
- Un *split* multiplica las acciones de cada lote; el coste no cambia.
- La venta de derechos sin retención y la devolución de prima reducen el **coste reducido** de los lotes vivos en proporción; el coste original no se toca. Una venta de derechos con retención se considera un dividendo y no rebaja coste.
- Una conversión de ticker traslada los lotes al valor nuevo; un traspaso entre cuentas no los altera.
- La **plusvalía realizada** de una venta (importe − coste FIFO − gastos) se calcula y se muestra como dato aparte. No se suma a las «ganancias del año», que siguen recogiendo solo rentas menos gastos, como en la hoja, para que los objetivos anuales sean comparables.

Los lotes no se guardan: se reconstruyen en cada recorrido de las operaciones, de modo que corregir una compra antigua actualiza todo lo posterior.

### 4.3 Cálculos con precios

El cuadro de cartera combina el estado del motor con el último precio, el tipo de cambio y el calendario de dividendos vigente, según las fórmulas del §6 de la especificación. No se guarda nada. Las fotos de cartera a cierre de trimestre y de año (RF-42), que congelarán esos valores, están pendientes (4.1).

## 5. Precios y tipos de cambio

**Precios**: una hoja de Google con una fila por valor y dos pestañas publicadas como CSV:

| Pestaña | Columnas | Fórmula |
|---|---|---|
| `actual` | ticker, precio, moneda, fecha y hora | `GOOGLEFINANCE(ticker; "price")` |
| `cierre` | ticker, fecha de cierre, precio | precio de cierre en el último fin de trimestre, con la fecha calculada en la propia hoja (pendiente, con las fotos, 4.1) |

Al abrir el cuadro de cartera, la aplicación lee `actual` si la última lectura tiene más de 60 minutos, sin hacer esperar más de 4 segundos: si tarda más, pinta con lo guardado. Las lecturas que coinciden en el tiempo comparten la misma petición (`refreshMarketIfStale` en `src/lib/server/market.ts`); la que esté en curso se libera con un `.finally` encadenado, nunca dentro de la propia función, porque una llamada sin nada que leer acabaría antes de asignarse y dejaría bloqueadas todas las siguientes. Desde `/precios` se puede forzar la lectura («Leer ahora»): espera a la que haya en curso y hace la suya. Cada lectura anota en `setting` (`prices_skipped`) los tickers de la hoja que no ha podido usar, y `/precios` los enseña: los que no son de ningún valor (o de uno sin moneda) y los de filas sin un precio válido (celda vacía o con error, como `#N/A` mientras `GOOGLEFINANCE` carga). La primera fila no cuenta, por si es la de títulos. Cómo montar la hoja: [hoja-precios.md](hoja-precios.md). La pestaña `cierre` servirá para generar la foto trimestral aunque la aplicación estuviera parada ese día. La URL de la hoja es un secreto de configuración (`PRICES_CSV_URL`). Si la lectura falla, se usa el último precio guardado mostrando su fecha y el error queda anotado en `setting`; cualquier precio se puede corregir a mano.

**Tipos de cambio**: fichero diario de referencia del BCE, con su histórico, guardado en `fx_rate`. Se pone al día en esa misma lectura como mucho cada 6 horas. Al registrar una operación en divisa, el formulario pide a `/movimientos/cambio` el cambio de su fecha, o el del último día hábil anterior.

## 6. Interfaz

| Ruta | Pantalla | Requisitos |
|---|---|---|
| `/` | Cuadro de cartera: totales, tabla por valor, previsión mensual, distribución | RF-19 a RF-24 |
| `/precios` | Estado de las fuentes de precios y cambios, y precio a mano | RF-43 a RF-46 |
| `/movimientos` | Listado de movimientos con acumulados, métricas y objetivos en cabecera | RF-07, RF-25, RF-26 |
| `/movimientos/nuevo` y `/movimientos/[id]` | Alta por tipo de operación (también duplicado); edición y borrado. La alta rápida por lotes está aplazada (1.9) | RF-01 a RF-05 |
| `/dividendos` y `/dividendos/[id]` | Solapas «Próximos dividendos» (la primera, que es la que abre el menú), «Cambios de dividendo», «Calendario previsto», «Historial» y «Análisis crecimiento» (`?vista=`); sin `?vista=`, la última recordada. El historial tiene las vistas Evolución, Mes, Valor y Tabla completa (`?ver=`); las dos últimas acaban con el total de toda la historia. En la ficha, alta de un cambio | RF-16 a RF-18, RF-38, RF-40 |
| `/seleccion` | Listas ordenables, revisión mensual, texto para copiar | RF-31 a RF-36 |
| `/conciliacion` | Saldo real de cada cuenta frente al calculado, e historial de conciliaciones | RF-12 |
| `/ajustes` | Cuentas (`/ajustes/cuentas`), valores (`/ajustes/valores` y su ficha), objetivos anuales (`/ajustes/objetivos`), conectores MCP autorizados (`/ajustes/conectores`), importación desde MyInvestor (`/ajustes/myinvestor`, [myinvestor.md](myinvestor.md)), importación de los datos de la hoja que no son operaciones, exportación de validación, descarga de copia y restauración | RF-47, RF-49 |
| `/valores` | *Pendiente (3.1)*: lista de valores en estudio y ficha de cada uno | RF-27 a RF-30 |
| `/analisis` | Solapas de análisis (`?vista=`; sin ella, la última recordada). «Ranking» (solapa `Análisis cartera` de la hoja): valores por valor de mercado con país, peso, coste reducido, P/G, dividendo bruto previsto y su peso, ordenable por cualquier columna; hoy o al cierre de un año anterior con precios de diciembre (`?anio=`), con el cuadro de cartera calculado a esa fecha (`loadPortfolio` con `asOf`: operaciones, último precio, cambio y calendario de ese día o anteriores). «Compras» (hojas «Compras año …» del libro «Análisis empresas»): importe de compra sin comisiones de un año (`?anio=`, por defecto el último con compras) o de un rango (`?desde=&hasta=`) por valor, país y supersector con sus sectores, con % y nº de compras; solo compras de acciones y derechos o, con `?ventas=1`, restando las ventas (`engine/purchases.ts`) | RF-37 (en parte) |
| `/informes` | *Pendiente (fase 4)*: evolución del top 50, evolución de la inversión | RF-37, RF-39 |

Rutas sin pantalla: `/auth/login`, `/auth/callback` y `/auth/logout` (inicio de sesión), `/health` (comprobación de salud de Fly), `/api/v1/…` (API, [api.md](api.md)), `/mcp` y `/oauth/…` (conector MCP, [mcp.md](mcp.md)), y `/ajustes/copia` y `/ajustes/validacion` (descargas).

Un selector de cartera en la cabecera fija a cuál se refiere todo lo demás. La elección se recuerda en una *cookie* de un año. En el móvil (hasta 700 px de ancho) la cabecera deja a la vista el nombre, la cartera y un botón de tres rayas que despliega las pantallas, la versión y «Salir»; el menú se cierra al cambiar de pantalla o con Esc. Las tablas anchas se sustituyen por listas: en movimientos, las columnas esenciales con detalle al tocar una fila; en próximos dividendos, una línea por cobro. El alta de operaciones es un formulario de una columna.

**Ventanas emergentes.** La ficha de un valor (desde el cuadro y desde Ajustes → Valores), la edición de un movimiento y su alta o duplicado (desde el listado) se abren encima de la pantalla en vez de cambiar de página. Componentes en `src/lib/components/`: `Dialog` (la ventana, con `<dialog>`), `SecurityDialog`, `OperationDialog` (edición) y `NewOperationDialog` (alta). Cargan los datos de la página de siempre con `readPage` (`src/lib/page-data.ts`: `preloadData` con un parámetro `lectura` distinto en cada lectura, porque `preloadData` guarda lo que carga) y envían a sus acciones con `use:enhance`; al guardar cierran y recargan la pantalla de debajo, salvo «Guardar y añadir otra», que deja abierta el alta. Los formularios están en componentes que comparten la página y la ventana (`SecurityForm`; `OperationEditor` y `OperationCreator`, los dos sobre `OperationForm`). En ventana, `OperationForm` pone el foco en el primer campo (en el valor tras «Guardar y añadir otra») para trabajar solo con el teclado. Con Ctrl, ⌘ o Mayúsculas el enlace abre la página completa. **Atajos:** Esc cierra la ventana y Ctrl+Intro (⌘+Intro en Mac) pulsa su botón por defecto, el marcado con `data-default` (hoy «Guardar» en movimientos y valores, no «Guardar y añadir otra»). Si hay varios formularios con botón por defecto, vale el del formulario donde está el foco. Antes de enviar, `Dialog` saca y devuelve el foco del campo, para que se complete como al salir de él (las fechas de `DateInput`, por ejemplo). Toda ventana nueva con un botón por defecto debe marcarlo.

**Próximos dividendos** (`/dividendos?vista=proximos`, motor en `src/lib/engine/upcoming.ts`). Una tabla por mes, el en curso y el siguiente, como la de la vista Mes del historial con una columna inicial de fecha de cobro y «Notas» en lugar de «Causa». Lo ya cobrado lleva su fecha e importe reales. Lo que prevé el calendario vigente y aún no se ha cobrado lleva el importe previsto (calendario por acciones de hoy; el neto, tras las retenciones, como en el PADI) y una fecha estimada: el primer cobro del valor en el mismo mes del año anterior, un año después (el 29 de febrero pasa al 28) y pasada al lunes si cae en sábado o domingo. Si la fecha estimada ya ha pasado sin cobro anotado, o no hay cobro hace un año para estimarla, lo dicen las notas. Delante de la fecha, un ✓ verde marca lo ya cobrado y una ✗ roja lo que debía haberse cobrado y no está anotado. Las columnas tienen el mismo ancho en las dos tablas, para comparar un mes con otro, y caben desde 700 px; por debajo, cada cobro es una línea (fecha, valor e importe; debajo acciones por dividendo, el mismo mes del año anterior y la diferencia, y las notas). La comparación usa `compareMonth` sobre una copia del historial en la que lo previsto cuenta como cobrado, así que las notas explican las diferencias igual que la vista Mes (y aparecen también los valores que cobraron hace un año y ya no, como vendidos). Los textos de la causa, comunes a las dos vistas, están en `src/lib/dividend-notes.ts`.

**Análisis crecimiento** (`/dividendos?vista=crecimiento&anio=`, motor en `src/lib/engine/growth.ts`, RF-40). Un año completo frente al anterior (por defecto el último completo), en bruto o neto, en total y valor a valor, con la diferencia repartida en cuatro partes que suman exacto: **orgánico**, **compras y ventas del año**, **compras y ventas del año anterior** (lo que aporta cobrar el año entero lo comprado o vendido el año anterior) y **tipo de cambio**. Método: el año se pasa al cambio medio del anterior (la diferencia es la divisa); cada mes con cobro se empareja con el mismo mes del año anterior, o con el de al lado si se ha movido, y en cada pareja se aplica la fórmula de `Crecimiento div` de la hoja (acciones: variación de acciones × dividendo de ahora, o el de antes si bajan; orgánico: el resto, las acciones comunes × la variación del dividendo por acción). Un cobro sin pareja es orgánico si en esa fecha del otro año se tenían acciones (dividendo nuevo, extraordinario, suspendido o recortado) y de acciones si no. El efecto de las acciones se parte por las del 1 de enero: de las del cobro del año anterior a las del 1 de enero es del año anterior; de ahí a las del cobro, del año. Los redondeos y, en neto, los cambios de retención van al orgánico. Orgánico más compras y ventas del año anterior es lo que daba el método de años anteriores del propietario (dividendo con las acciones del 1 de enero menos lo cobrado el año anterior). Si falta el nº de acciones o el dividendo por acción de algún cobro, o cambia la moneda, la diferencia del valor queda «sin repartir». Al pasar el ratón por una cifra de la tabla o del resumen (o al tocarla en el móvil) se abre una ventana emergente propia, no el `title` del navegador, que recorta los textos largos, con el cálculo cobro a cobro; para eso el motor devuelve el detalle de cada cobro (`steps`) y los cambios medios. Debajo, el resumen de todos los años. Las acciones a fin de cada mes se leen en una sola pasada (`heldIn` de `src/lib/server/history.ts`).

**Fechas.** Se muestran como DD/MM/AAAA (`date()` de `format.ts`), pero todos los campos donde se teclea una fecha usan el componente `DateInput`, que se escribe siempre como año-mes-día (`2026-12-06`): el campo de fecha del navegador sigue el idioma del sistema (mes/día/año en inglés) y no se puede fijar. `DateInput` es un campo de texto que pone los guiones al teclear cifras, completa al salir (`20261206`, `2026-1-6`), no deja enviar una fecha que no existe o fuera de `min`/`max`, y tiene un botón que abre el calendario del navegador. Lo envía con el mismo nombre y formato que un campo de fecha, así que el servidor no cambia. Funciones en `src/lib/date-input.ts`, con pruebas. La única excepción es el selector de mes del historial de dividendos, que no se teclea.

**Preferencias de pantalla** en *cookies* de un año, para que el servidor pinte ya la vista elegida: `metricas` (métricas anuales abiertas o cerradas en movimientos), `acumulados` (columnas «Capital invertido» y «Ganancias año») `meses` (columnas de meses del cuadro: ocultas, por acción o total), y en dividendos `dividendos` (última solapa), `historial` (última vista del historial) y `medida` (bruto, neto o por acción).

## 7. Acceso y seguridad

- Inicio de sesión con Google (OpenID Connect). Solo se admite **una dirección de correo**, configurada como secreto; cualquier otra cuenta se rechaza.
- Sesión en *cookie* firmada, `HttpOnly`, `Secure`, `SameSite=Lax`, de 30 días.
- Todas las rutas exigen sesión, salvo el inicio de sesión, una comprobación de salud sin datos y los ficheros de `static/`. La comprobación está en `src/hooks.server.ts`; el inicio de sesión, en `src/lib/server/auth.ts`. En desarrollo, sin secretos de acceso configurados, no se pide sesión.
- La API para asistentes (`/api/v1`, [documentación](api.md)) es la excepción: no usa la sesión, sino un token propio (`API_TOKEN`) en la cabecera `Authorization`, comparado en tiempo constante. Sin token configurado está desactivada.
- El servidor MCP (`/mcp`, [documentación](mcp.md)) acepta tokens OAuth emitidos por la propia aplicación, que hace de servidor de autorización para el único usuario: registro dinámico limitado a direcciones de vuelta de Claude y del bucle local, PKCE S256, consentimiento con la sesión del propietario, códigos y tokens guardados como hash, refresco con rotación y revocación en Ajustes → Conectores. También acepta `API_TOKEN`. Los metadatos de descubrimiento (`/.well-known/…`) y los puntos `/oauth/register` y `/oauth/token` son públicos.
- Protección CSRF: la comprobación de origen de los envíos de formulario la hace `hooks.server.ts` (no SvelteKit), para poder exceptuar `/oauth/register` y `/oauth/token`, que llegan del servidor de Claude sin cabecera `Origin`.
- HTTPS forzado; el certificado lo emite y renueva Fly con Let's Encrypt.
- Secretos (cliente de Google `OAUTH_CLIENT_ID` y `OAUTH_CLIENT_SECRET`, `ALLOWED_EMAIL`, `SESSION_SECRET`, `API_TOKEN`, `PRICES_CSV_URL` y, cuando exista, la credencial de la copia externa) como secretos de Fly, nunca en el repositorio. La acción de despliegue copia los de Google desde los secretos del repositorio y genera `SESSION_SECRET` la primera vez; `API_TOKEN` y `PRICES_CSV_URL` se ponen a mano con `flyctl secrets set`.
- Cada máquina de Fly es una microVM Firecracker aislada, y las instantáneas de volumen se guardan cifradas.

## 8. Despliegue y operación

### 8.1 Fly.io

| Elemento | Configuración |
|---|---|
| Máquina | `shared-cpu-1x`, 512 MB, una sola, en París (`cdg`); Madrid ya no admite recursos nuevos |
| Volumen | 1 GB montado en `/data`, con retención de instantáneas de 30 días |
| Parada y arranque | `auto_stop_machines = "stop"`, `auto_start_machines = true`, `min_machines_running = 0` |
| Comprobación | `GET /health` cada 30 s; responde `ok`, la versión y el *commit* desplegados (por ejemplo `ok 1.0.0 6f90699`), para comprobar un despliegue sin iniciar sesión |
| Imagen | `Dockerfile` de dos etapas sobre `node:26-slim`; la de ejecución lleva solo `build/` (sin `node_modules`) |
| Versión | Semántica, en `package.json` (cómo se sube: CLAUDE.md, Despliegue). La cabecera la muestra junto a «Salir» («v1.0.0»), con el *commit* y la fecha de despliegue al pasar el ratón: el despliegue los pasa a la imagen con `--build-arg APP_COMMIT` y `APP_BUILT_AT`, que quedan como variables de entorno (`src/lib/server/version.ts`) |
| Dominio | `fly certs add invest.jdmuriel.com` y un registro CNAME de `invest` hacia el nombre `.fly.dev` de la aplicación |
| Red | IPv4 compartida e IPv6, sin IP dedicada |

El proxy de Fly comprueba cada pocos minutos si la máquina tiene tráfico y la para si no lo tiene; con la primera petición la vuelve a arrancar, en unos 2 segundos más el arranque de la aplicación. La página de entrada es ligera para que esa espera sea la única.

Se empieza con `"stop"`. El modo `"suspend"` reanuda en décimas de segundo, pero se deja para más adelante porque congela la memoria del proceso y hay que comprobar que la aplicación lo tolera.

**Coste previsto**, con los precios publicados por Fly:

| Concepto | Precio | Estimación mensual |
|---|---|---|
| Máquina de 512 MB encendida | 3,69 $/mes si no se parase nunca (algo más en Europa) | unos céntimos con 10 h de uso |
| Disco raíz con la máquina parada | 0,15 $/GB/mes | ≈ 0,10 $ |
| Volumen de 1 GB | 0,15 $/GB/mes | 0,15 $ |
| Instantáneas de volumen | 0,08 $/GB/mes, primeros 10 GB gratis | 0 |
| Certificado | primeros 10 gratis | 0 |
| IPv4 compartida e IPv6 | gratis | 0 |
| **Total** | | **≈ 0,30 $/mes**; menos de 5 $ aunque no se parase nunca |

### 8.2 Copias de seguridad

| Capa | Mecanismo | Retención |
|---|---|---|
| 1 | Instantánea diaria automática del volumen, en Fly | 30 días |
| 2 | Copia externa a Google Cloud Storage (*pendiente, 1.11*) | 60 copias diarias y una mensual indefinida |
| 3 | Descarga manual desde `/ajustes` | la que decida el usuario |

Hoy funcionan las capas 1 y 3. La descarga genera una copia consistente con `VACUUM INTO` (`src/lib/server/store.ts`). La copia externa, cuando se haga, funcionará así: tras cada cambio se marca la base de datos como pendiente; a los dos minutos sin más cambios, y también al recibir la señal de parada, la aplicación genera una copia consistente (`VACUUM INTO`), la comprime y la sube como `diaria/AAAA-MM-DD.db.gz` y `mensual/AAAA-MM.db.gz`, sobrescribiendo las del mismo día y mes. Una regla de ciclo de vida del *bucket* borra las diarias con más de 60 días. La aplicación usa una cuenta de servicio con permiso solo sobre ese *bucket*.

**Restaurar** es subir un fichero de copia desde `/ajustes`: la aplicación lo valida, guarda antes una copia de la base actual y lo sustituye. Es el mismo mecanismo que carga la migración inicial.

### 8.3 Entornos y despliegue

- **Local**: `npm run dev` sobre `data/invest.db` (o la carpeta que indique `DATA_DIR`). Sin esa base, arranca con una vacía; para trabajar con datos reales se usa una copia descargada de producción, que nunca se versiona. Las pruebas crean bases en memoria con datos inventados.
- **Producción**: la acción `.github/workflows/desplegar-fly.yml` hace `flyctl deploy --remote-only` con cada cambio en `main` que no sea solo documentación, usando un *token* de despliegue guardado como secreto del repositorio. Las migraciones de esquema se aplican al arrancar, cada una en su transacción. No se hace una copia antes de migrar: la red de seguridad es la instantánea diaria del volumen, y conviene descargar una copia antes de desplegar un cambio de esquema delicado.

## 9. Migración y validación

1. **Importador** (`scripts/importar-legacy`): lee el Excel local y genera una base SQLite. No se ejecuta en producción ni sube el Excel a ningún sitio.
   - Valores, sectores, retenciones y calendario de dividendos desde `Control cartera`; fichas desde `Valores en estudio`.
   - Operaciones de los tres registros, con una tabla de normalización de tipos, monedas (`EU`, `UEUR`, vacías) y cuentas. Las filas que no se puedan interpretar se listan para revisarlas a mano; no se descartan en silencio.
   - Cambios de dividendo, histórico mensual de precios de la selección y fotos anuales del top 50.
2. **Validación automática**: el importador compara lo que calcula el motor con lo que dice la hoja, fila a fila, para saldo de cada cuenta, capital, resultado del año y acciones y coste de cada valor, y emite un informe de diferencias.
3. **Carga**: la base generada se sube a producción con la función de restaurar.
4. **Periodo en paralelo**: cada operación nueva se registra en ambos sitios y la exportación de validación (RF-49) se compara con la hoja.

**Privacidad**: el repositorio es público. El Excel, las bases de datos, las copias y los informes de diferencias están excluidos por `.gitignore`. Las pruebas usan una cartera inventada. Antes de cada *commit* del importador se revisa que no contenga importes ni cantidades reales, ni siquiera en comentarios o datos de prueba.

## 10. Cuestiones abiertas

### 10.1 Reconciliación con la hoja (resuelto)

Decisiones tomadas con el propietario y aplicadas en el importador:

- **FIFO en todo el histórico.** La hoja restaba del coste el importe de cada venta parcial; la aplicación da de baja los lotes más antiguos a su coste original.
- **Venta y recompra el mismo día = traspaso.** Las parejas de venta en un broker y compra en otro se migran como traspaso de valores: los lotes conservan fecha y coste, y solo se mueve el efectivo. Si la recompra es mayor que la venta, el exceso es una compra normal.
- **Fechas.** Las operaciones se ordenan por fecha; la hoja tiene algunas filas fuera de orden, que el informe de importación lista para revisarlas.

Diferencias esperadas frente a la hoja, que el informe de importación detalla (la lista completa, con erratas y fallos encontrados después, está en [incidencias-migracion.md](incidencias-migracion.md)):

- el coste de los valores traspasados difiere en la diferencia de precio entre la venta y la recompra, que la hoja sumaba al coste;
- el «capital invertido» del registro principal difiere en céntimos desde mediados de 2022, por una fila de la hoja a la que le falta la fórmula del resultado;
- el registro principal suma al capital invertido el resultado de cada año cerrado y los registros secundarios no. La aplicación calcula las dos magnitudes: capital aportado, y capital invertido con resultados capitalizados.

### 10.2 Otras

- **Región de Fly**: París (`cdg`). Madrid está retirada para recursos nuevos.
- **Capa gratuita de Google Cloud Storage**: según fuentes de terceros cubre 5 GB solo en regiones de EE. UU.; se confirma al crear el *bucket*. Fuera de ella, el coste de unos megas seguiría siendo de céntimos.
- **Precio de cierre trimestral en la hoja de precios**: hay que probar que `GOOGLEFINANCE` devuelve el histórico de todos los mercados usados.

## 11. Plan

El plan por fases, el estado de cada tarea y el diario de sesiones están en [plan.md](plan.md).
