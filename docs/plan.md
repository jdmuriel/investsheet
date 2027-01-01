# Plan de trabajo

Estado del proyecto y pasos pendientes. **Se actualiza en cada sesión**: al terminar una tarea se marca `[x]` y se añade una línea al [diario](#diario-de-sesiones).

Documentos de referencia: [especificación](especificacion.md) (qué hay que hacer, requisitos `RF-nn`, y su [grado de avance](especificacion.md#12-grado-de-avance)), [diseño](diseno.md) (cómo), [descripción de la hoja actual](descripcion-hoja-actual.md), [incidencias de la migración](incidencias-migracion.md) (diferencias con la hoja, erratas y fallos de importación) y [hoja de precios](hoja-precios.md).

Dificultad orientativa de cada tarea, para elegir modelo: 🟢 mecánica y acotada · 🟡 normal · 🔴 delicada (cálculo financiero, seguridad o migración de datos).

## Estado actual (11 de diciembre de 2026)

- **En producción**: <https://invest.jdmuriel.com>, con inicio de sesión de Google y los datos históricos cargados (3 carteras, 2.918 operaciones). Todo lo hecho está fusionado en `main` y desplegado; el esquema va por la migración 15. Node 26 (LTS) en la imagen y en la acción de despliegue.
- **Servidor MCP con OAuth** en `/mcp` (1.19), desplegado el 26/11 y en uso: el propietario lo tiene como conector en Claude (herramientas `mcp__investsheet__*`).
- **Funciona (fase 1)**: listado de movimientos con acumulados, métricas anuales y objetivos, con vista de móvil y edición en ventana emergente; alta, edición, duplicado y borrado de operaciones; cartera fija en la barra superior; mantenimiento de cuentas y valores; conciliación de saldos; exportación de validación con el formato de `Log` y de `Control cartera`; API para asistentes (con token, ya activa); descarga y restauración de la base de datos; instalable como aplicación (1.15).
- **Funciona (fase 2)**: cuadro de cartera en la portada, con el orden de `Control cartera` por defecto y editable, columnas de dividendo por meses y ficha del valor en ventana emergente; calendario y cambios de dividendo; precios desde la hoja publicada «investsheet — precios» o a mano; tipos de cambio del BCE; importación de los datos de la hoja que no son operaciones. Comparado valor a valor con `Control cartera`: las diferencias que quedan están explicadas en las [incidencias](incidencias-migracion.md) (C5, C6, C9, C10).
- **Funciona (fase 3)**: selección mensual en `/seleccion` (3.2), ya cargada con la solapa `Selección` y sus 34 revisiones, con la variación coloreada y la evolución del precio de cada valor dibujada. El 22/11 el propietario empezó a usarla y pidió una tanda de mejoras, ya hechas y desplegadas (ver 3.2): manejo con teclado, compras en los gráficos, tabla de variaciones, ficha del valor en ventana emergente sin perder el orden, invertido en miles.
- **Migración**: revisadas las erratas de la hoja y corregidas en la aplicación y en la hoja (H2, H11, H13, H14). El resumen está al principio de [incidencias-migracion.md](incidencias-migracion.md).
- **No existe todavía**: copias automáticas externas (1.11, pasada a la fase 3), valores en estudio (3.1) e informes (fase 4). Las pruebas de extremo a extremo (1.16) se cancelan.
- **Precios** (2026-12-03): corregida la lectura de la fecha de la hoja de precios, que es estadounidense (mes/día/año); desplegado con la migración 11 y comprobado por el propietario. La columna D de la hoja ya sale en `aaaa-mm-dd`.
- **MyInvestor** (4.7): hecha la importación contra la API de su aplicación, en Ajustes → «Importar desde MyInvestor», con `npm run myinvestor` como alternativa si pide captcha. Desplegada el 3/12; desde el 6/12 el dividendo por acción de los cobros sin evento se puede cambiar (M3.2). El 11/12: la revisión de lo descargado se guarda en la base y ya no se pierde si Fly.io para la máquina (M3.12, 1.0.1); tras eso MyInvestor pidió captcha al entrar, y desde la 1.0.2 se entra siempre con el mismo identificador de dispositivo (M3.13). **Sin comprobar todavía si con eso deja de pedirlo.**
- **Mejoras tras el primer uso** (2026-11-21): hecha toda la lista M1.x y M2.x (más abajo), fusionada y desplegada, y corregidos los cambios de dividendo con fecha anterior al calendario importado.
- **Versión 1.0.0** (2026-12-11): primera con número, visible en la cabecera y en `/health`. Incluye toda la lista M3.x: Ctrl+Intro en las ventanas emergentes, «Leer ahora» corregido con los tickers no leídos en `/precios` y la solapa «Próximos dividendos». En producción está la **2.2.0** (2.2.0: solapa «Análisis crecimiento» en dividendos, tarea 4.5; 2.1.0: el menú «Dividendos» abre «Próximos dividendos» y el historial da el total de toda la historia, M3.20; 2.0.0: API en inglés y cambios de dividendo por la API y el MCP, M3.14 y M3.15; 2.0.1 a 2.0.3: «Próximos dividendos» en el móvil y como primera solapa, menú plegado en el móvil, M3.17 a M3.19); con ella se anotaron las subidas de `BMY` (con su primer calendario) y `O` del 9/12.
- **Pendiente del propietario**: pegar en `/precios` la dirección de edición de la hoja de precios (para el botón «Abrir hoja de precios»); dejar bien el dividendo de `O` (en su ficha, borrar la versión suelta del calendario del 11/11/2026 y volver a meter el cambio a 0,274 desde el 11/11; el calendario importado tenía 0,27 aunque los cambios anotados llegaban a 0,2715); añadir a la hoja de precios `BMY`, `GOOGL` y los 9 candidatos dados de alta desde `Selección` (AD, DGE, ENX, ASML, META, AMZN, BNTX, NOVO-B, LDA); instalar la aplicación en el móvil y el Chromebook; comprobar en `/precios`, con «Leer ahora», que `REP` ya tiene precio (si no, la página dice ahora por qué); volver a entrar en MyInvestor desde la aplicación al cabo de unas horas sin reintentar antes (la primera vez con el dispositivo fijo pedirá seguramente el SMS) y decir si sigue el captcha. No quiere usar el *script* local.
- **Siguiente paso propuesto**: saber si MyInvestor sigue pidiendo captcha con el dispositivo fijo. Si lo sigue pidiendo, buscar otra salida que no sea el *script* local (por ejemplo, ver si depende de la IP de salida de Fly.io); si no, acompañar la importación del propietario, ajustando lo que haga falta. Después, seguir con el periodo en paralelo (1.17).
- La hoja de cálculo sigue siendo la fuente de verdad hasta validar un mes en paralelo.

## Cómo retomar el trabajo en una sesión nueva

1. Leer este fichero y `CLAUDE.md`.
2. `npm ci`, y después `npm run check` y `npm test` para confirmar que todo parte en verde.
3. Los datos reales **no están en el repositorio**. Para trabajar con ellos hay que pedir al propietario una copia descargada desde Ajustes → «Descargar una copia» y dejarla en `data/invest.db`, y una copia de la hoja en `legacy/Inversión.xlsx` (las dos carpetas están en `.gitignore`; un contenedor nuevo empieza sin ellas).
4. Sin datos reales se puede desarrollar igual: las pruebas usan datos inventados.
5. Antes de dar por nueva una diferencia con la hoja, mirar [incidencias-migracion.md](incidencias-migracion.md); si lo es, anotarla allí.
6. Desde el entorno de desarrollo en la nube no se ha comprobado el acceso al servidor del BCE ni a la hoja de precios publicada: sus lecturas se prueban con ficheros de ejemplo. Para ver lo que trae la hoja de precios, se descarga con el conector de Drive (hoja «investsheet — precios», `download_file_content` con `exportMimeType` `text/csv`) y se pasa por `parsePriceCsv`; solo contiene tickers y precios públicos.
7. **Datos de la selección en local**: la copia de `data/invest.db` del 19 de noviembre es anterior a la carga de `Selección`. Para ver la pantalla con datos sin tocarla, copiarla al *scratchpad*, aplicarle `applyExtras(db, await readExtras('legacy/Inversión.xlsx'), fecha)` de `src/lib/server/legacy-extras.ts` y arrancar `npm run dev` con `DATA_DIR` apuntando a esa copia.
8. **API de producción desde la sesión**: el token está guardado como secreto de red del entorno de Claude Code para `invest.jdmuriel.com`; basta con `curl https://invest.jdmuriel.com/api/v1/...` sin cabecera de autorización (la pone el proxy). Uso en [api.md](api.md). Así se han hecho las correcciones de datos en producción (`keepEffects`, `PATCH` de valores y de cambios de dividendo).
9. **Desplegar**: con el visto bueno del propietario, fusionar en `main`, mirar si el *push* ha lanzado la acción `desplegar-fly.yml` (desde la sesión unas veces la lanza y otras no); si no, lanzarla a mano (`workflow_dispatch`), y comprobar que responde la versión nueva.
10. **Antes de cada *commit***: pasar `npm run check` y `npm test` *después* del último cambio. El 22/11 un despliegue falló por tocar una línea tras comprobar. Si el despliegue falla, leer el registro de la acción (`get_job_logs`): los avisos de «Node.js 20 is deprecated» no eran la causa.
11. **Comprobar que la versión nueva responde**: `curl https://invest.jdmuriel.com/health` responde `ok`, la versión de `package.json` y el *commit* desplegado (por ejemplo `ok 1.0.0 6f90699`) en cuanto termina el despliegue (unos 2-4 minutos). Las páginas piden sesión, así que no sirven para comprobar el contenido.
12. **Ver una pantalla con datos reales**: copia de `data/invest.db` en el *scratchpad* (punto 7), `DATA_DIR=<copia> npx vite dev --port 5199` y Playwright. Las capturas y los números que se vean son reales: no van al repositorio, ni siquiera como ejemplo en el diario (el clasificador de permisos lo bloquea, con razón).
13. **Google**: el conector de Drive puede buscar, crear y descargar ficheros del propietario, pero el de Google Sheets da «Permission denied» con sus hojas: no se pueden editar desde la sesión.

## Fase 1 — Registro de operaciones

Objetivo: poder dejar de usar la solapa `Log`.

- [x] **1.1 Esqueleto del proyecto.** SvelteKit 3 + TypeScript, adaptador Node, Vitest.
- [x] **1.2 Motor de cálculo** (`src/lib/engine`). Lotes FIFO, efectivo por cuenta, capital, resultado del año, métricas anuales. Con pruebas.
- [x] **1.3 Esquema e importador** (`src/lib/server/migrations.ts`, `scripts/importar-legacy.ts`). Importa los tres registros, trata como traspaso las ventas con recompra y genera un informe de diferencias con la hoja.
- [x] **1.4 Listado de movimientos** (`/movimientos`). Acumulados por fila, filtros por cartera, año, tipo y texto, métricas anuales.
- [x] **1.5 Inicio de sesión** con Google, limitado a una dirección (`src/lib/server/auth.ts`, `src/hooks.server.ts`).
- [x] **1.6 Copia y restauración manual** (`/ajustes`).
- [x] **1.7 Despliegue en Fly.io** con acción de GitHub (`.github/workflows/desplegar-fly.yml`), dominio y certificado.
- [x] **1.8 Alta, edición y borrado de operaciones** (RF-01 a RF-05, RF-08). 🔴
  - [x] Funciones puras que, a partir de los campos de un formulario, generan la operación con sus `cash_leg` y `position_leg`, una por tipo de operación (`src/lib/engine/operations.ts`). Con pruebas por tipo.
  - [x] Tipos frecuentes: dividendo, compra, aportación, interés, gasto, traspaso de efectivo, cambio de divisa.
  - [x] Resto de tipos: venta, retirada, derechos (compra, venta, conversión), ampliación liberada, devolución de prima, *split*, *spin-off*, conversión de ticker, traspaso de valores, opciones, promociones y fondos monetarios.
  - [x] Escritura en base de datos en una transacción, con registro en `audit_log` (`src/lib/server/operations.ts`).
  - [x] Formulario `/movimientos/nuevo` con campos según el tipo, descripción generada, vista previa de los efectos y saldo resultante de la cuenta al guardar.
  - [x] Edición y borrado desde la fila del listado (`/movimientos/[id]`, enlazado desde la fecha).
  - [x] Orden dentro del día (`seq`): nuevo al final del día, ajustable desde la pantalla de edición.
  - [x] Validaciones: no vender más de lo que hay (bloquea), aviso de saldo negativo (pide confirmación).
  - [x] Duplicar un movimiento desde su fila del listado (⧉), con la fecha de hoy: las acciones se ponen al día y el importe y las retenciones se recalculan con la misma proporción.
  - [x] Tipo de cambio tecleable al revés (euros por unidad de la moneda); se guarda siempre «moneda por euro» y el navegador recuerda la preferencia.
- [x] **1.10 Mantenimiento de cuentas y valores**: alta y edición desde Ajustes (`/ajustes/cuentas`, `/ajustes/valores`; lógica en `src/lib/server/masters.ts`), con auditoría. Las cuentas cerradas y los valores inactivos dejan de ofrecerse al dar de alta movimientos. 🟢
- [x] **1.12 Exportación de validación con el formato de `Log`** (RF-49), con solapa de diferencias. Desde Ajustes o con `npm run validar`; cálculo en `src/lib/engine/log-export.ts`, libro en `src/lib/server/validation.ts`. 🟡
- [x] **1.13 Mejoras del listado.** 🟢
  - [x] Columnas de acumulados siempre visibles: fijas a la derecha en pantallas anchas.
  - [x] Vista reducida en móvil: resumen de saldos y una línea por movimiento, de lo más reciente a lo más antiguo, con el detalle al tocarla.
  - [x] Periodos del listado: por defecto «Últimos movimientos» (mes anterior completo y mes en curso); además mes, trimestre y año en curso, años anteriores y todos (`src/lib/period.ts`).
  - [x] Lo más reciente a la vista al abrir.
  - [x] Conciliación (`/conciliacion`): introducir el saldo real del broker y ver la diferencia (RF-12). Queda anotada en la tabla `reconciliation` (migración 4).
- [x] **1.14 Objetivos anuales** (RF-26): el importador toma los de la cabecera de cada registro; se editan en Ajustes → Objetivos (`/ajustes/objetivos`, lógica en `src/lib/server/goals.ts`) y el listado muestra su consecución junto a las métricas (`src/lib/engine/goals.ts`). 🟢
- [x] **1.15 Aplicación instalable**: manifiesto, icono propio (también para iOS y como icono «maskable» de Android) y accesos directos a «Nuevo movimiento» y «Movimientos». Sin *service worker* ni uso sin conexión (diseño §2). 🟢
- [ ] ~~**1.16 Pruebas de extremo a extremo** de los flujos principales con Playwright.~~ **Cancelada** (2026-12-03): no compensa en una aplicación personal.
- [x] **1.18 API para asistentes** ([documentación](api.md)): consulta de estado y operaciones, y alta, edición y borrado con simulación previa, en `/api/v1` con token (`API_TOKEN`). Lógica en `src/lib/server/api.ts`. 🔴
  - [x] *Propietario*: crear el secreto `API_TOKEN` en Fly y guardarlo como secreto de red del entorno de Claude Code. Comprobado el 2026-11-19.
- [x] **1.19 Servidor MCP con OAuth** ([documentación](mcp.md)): `/mcp` (Streamable HTTP sin sesiones) con las herramientas de `src/lib/mcp/` sobre `api.ts`, y la aplicación como servidor de autorización OAuth 2.1 (registro dinámico, PKCE, refresco con rotación; migración 10). Accesos revocables en Ajustes → Conectores. Acepta también `API_TOKEN` (Claude Code en la nube). 🔴
  - [ ] *Propietario*: tras desplegar, añadir el conector en Claude (Ajustes → Conectores → personalizado, `https://invest.jdmuriel.com/mcp`) y dar acceso.
- [ ] **1.17 Periodo en paralelo** (en curso): un mes registrando en la hoja y en la aplicación, comparando con la exportación de validación.

## Fase 2 — Cartera y dividendos

Objetivo: poder dejar de usar `Control cartera` y `Variación divs`.

- [x] **2.1 Migración de esquema** (6): tablas `price`, `fx_rate`, `dividend_schedule`, `dividend_change`. 🟢
- [x] **2.2 Hoja de precios.** 🟡
  - [x] Formato e instrucciones para crearla y publicarla como CSV: [hoja-precios.md](hoja-precios.md).
  - [x] Lectura con caché de 60 minutos, último precio conocido si falla y corrección manual en `/precios` (RF-43, RF-46). `src/lib/server/market.ts`.
  - [x] *Propietario*: crear la hoja, publicarla y guardar su dirección como secreto `PRICES_CSV_URL` en Fly. Hecho el 2026-11-19 (la hoja «investsheet — precios» de su Drive).
  - [ ] Pestaña `cierre` (precio de cierre de fin de trimestre): se hará con las fotos de cartera (4.1).
- [x] **2.3 Tipos de cambio del BCE** con histórico (se descargan solos; el histórico completo la primera vez), y sugerencia del cambio al registrar una operación (RF-03, RF-45). 🟡
  - [x] Comprobar en producción que la descarga del BCE funciona. Comprobado por el propietario el 2026-11-19.
- [x] **2.4 Importar el calendario de dividendos** desde `Control cartera`, junto con el último precio y cambio de cada valor (`src/lib/server/legacy-extras.ts`). Lo hace el importador y, sobre una base ya en uso, Ajustes → «Importar datos de la hoja». 🟡
- [x] **2.5 Cuadro de cartera** en `/` (RF-19 a RF-24): totales, tabla por valor ordenable y filtrable, previsión de 12 meses y distribución por valor, sector, supersector y país; vista de móvil. Cálculo en `src/lib/engine/portfolio.ts`. 🔴
  - [x] Zona y *tier* de cada valor: se importan de `Selección` (3.2) y se editan en Ajustes → Valores. La zona es España, EE. UU. o resto del mundo: decide la lista de la selección y su inversión máxima, y filtra el cuadro.
  - [x] Orden por defecto de los valores de cada cartera: el de las columnas de `Control cartera` (tabla `portfolio_security`, migración 8), importado con los demás datos de la hoja. Al ordenar por una columna, un botón vuelve a él. Se edita desde el cuadro (M1.9).
  - [ ] RF-22 completo: hoy se muestra lo cobrado desde la última compra en los valores que se reinvierten; falta definir con el propietario qué es «mantener el equilibrio».
- [x] **2.6 Cambios de dividendo** (RF-16 a RF-18) en `/dividendos`: una sola acción versiona el calendario y deja constancia; efecto anual por cartera y total por año; histórico de `Variación divs` importado. 🟡
- [x] **2.7 Exportación de validación con el formato de `Control cartera`.** 🟡

## Fase 3 — Estudio y selección

Objetivo: poder dejar de usar la hoja.

- [ ] **1.11 Copia externa automática a Google Cloud Storage** (diseño §8.2). 🟡 Pasada desde la fase 1 el 2026-12-03: no es crítica y el propietario quiere repensarla.
  - [ ] *Propietario*: crear el *bucket* y una cuenta de servicio con permiso solo sobre él; guardar su clave como secreto.
  - [ ] Subida tras cada cambio (con espera de 2 minutos) y al recibir la señal de parada. 🟡
  - [ ] Regla de ciclo de vida: 60 copias diarias, mensuales indefinidas. 🟢
- [ ] **3.1 Valores en estudio** (RF-27 a RF-30): migración de esquema, importación de la solapa, lista y ficha editable, aviso de objetivo sin revisar. 🟡
- [x] **3.2 Selección mensual** (RF-31 a RF-36) en `/seleccion`: cuatro listas (España, resto del mundo, EE. UU. y sin *tier*) ordenables arrastrando o con flechas; invertido con aviso del máximo por *tier* y zona, RPD, precio, objetivo, distancia y variación desde la última revisión; línea resumen con el formato de la hoja, copiable por valor, por lista o entera; cierre de revisión con el precio del día, propuestas y elección; parámetros editables. Importa de `Selección` las listas, *tiers*, objetivos, parámetros y las 34 revisiones, y da de alta los candidatos que no estaban. Cálculo en `src/lib/engine/selection.ts`, datos en `src/lib/server/selection.ts`, migración 8. 🟡
  - [x] Dibujar la evolución mensual de precios de cada valor: línea en cada fila (columna «Evolución») que al pulsarla despliega el gráfico con el objetivo y el detalle de cada revisión (`src/lib/components/PriceChart.svelte`; serie en `priceSeries` del motor).
  - [x] Variación coloreada: verde si sube y rojo si baja; tono claro a partir de la variación reseñable y oscuro a partir de la grande (`variationTone`).
  - [x] Mejoras tras el primer uso (2026-11-22): teclado (`j`/`k` fila, `Ctrl+j`/`Ctrl+k` mover, `c` copiar, `g` gráfico, `e` editar, `Esc`); botón «copiar» por línea; raya donde cae la fila al arrastrar; invertido en miles con un decimal y coloreado según el máximo (sin columna Máximo); RPD de más del 5 % en negrita; filas compactas; gráfico pequeño de 24 meses y grande de hasta 5 años, con rayas de principio de año y las compras marcadas (en el grande, con acciones, precio y total); bajo el grande, tabla de las 24 últimas variaciones con su precio y colores; ficha del valor en ventana emergente; el orden sin guardar se conserva al recargar los datos.
  - [ ] *Propietario*: tras desplegar, Ajustes → «Importar datos de la hoja» con una copia actual de la hoja (carga `Selección` y el orden de `Control cartera`), y añadir a la hoja de precios los candidatos nuevos.

## Fase 4 — Informes e importación de extractos

- [ ] **4.1 Fotos de cartera** al cierre de trimestre y de año (RF-42). 🟡
- [ ] **4.2 Top 50 y su evolución** (RF-37), importando las fotos anuales de la hoja. 🟢
- [x] **4.3 Dividendos por mes y año** con gráficos (RF-38): solapa «Historial» de `/dividendos`, con las vistas Evolución (acumulado del año frente al anterior, fecha en que se supera y previsión con el calendario), Mes (frente al mismo mes del año anterior, con la causa de cada diferencia y el texto para copiar), Valor y Tabla completa (valores en el orden de la cartera); en bruto, neto o por acción. Cálculo en `src/lib/engine/history.ts`. 🟢
- [ ] **4.4 Evolución de la inversión** (RF-39). 🟢
- [x] **4.5 Crecimiento de dividendos**: orgánico frente a compras (RF-40). 🟡 Mes a mes en la vista Mes del historial y, por año, en la solapa «Análisis crecimiento» de `/dividendos` (2.2.0): total y por valor, con orgánico, compras del año, arrastre del año anterior y tipo de cambio; método en [diseño](diseno.md#6-interfaz).
- [ ] **4.6 Importación de extractos CSV** de Degiro e Interactive Brokers (RF-09). 🔴
- [x] **4.7 Importación desde MyInvestor contra su API** (RF-09): dividendos con su desglose de retenciones, compras y ventas. 🔴 Notas de diseño en [myinvestor.md](myinvestor.md).

## Mejoras pedidas por el propietario (2026-11-21)

Lista de cambios tras usar la aplicación. **Toda hecha y desplegada el 2026-11-21.** Cómo están hechas las ventanas emergentes y las preferencias de pantalla: [diseño §6](diseno.md#6-interfaz).

**Cuadro de cartera (`/`)**

- [x] **M1.1** Cabecera: «Precios actualizados a las [fecha y hora] · gestionar precios y tipos de cambio» en lugar de «Precios del [fecha] · precios y cambios». 🟢
- [x] **M1.2** Quitar la tarjeta «P/G» de los valores. 🟢
- [x] **M1.3** Orden de las tarjetas: PADI bruto · PADI neto · Liquidez · Valor de mercado · Capital aportado. 🟢
- [x] **M1.4** Tarjeta final «Total» = liquidez + valor de mercado, con la línea «resultado total», que sale de «Capital aportado». 🟢
- [x] **M1.5** Quitar la línea «Peso equiponderado» y mostrar ese dato en un aviso (i) en la cabecera de la columna «Peso». 🟢
- [x] **M1.6** Columnas: «Precio» antes de «Coste»; «YOC» detrás de «RPD neta». 🟢
- [x] **M1.7** Desde cada fila: (a) ir a movimientos con todos los movimientos de todos los años de ese ticker; (b) editar el valor en una ventana emergente que, al guardar, refresca la fila. 🟡
  - [x] `/ajustes/valores/[id]` acepta también el ticker.
  - [x] En Ajustes → Valores, la edición también en ventana emergente.
- [x] **M1.8** Dividendo mensual previsto por valor (como las filas 30 a 53 de `Control cartera`): columnas de enero a diciembre que se muestran por acción o en euros totales (se recuerda en la cookie `meses`) y ventana emergente al pulsar el DPA. 🟡
- [x] **M1.9** Editar el orden de los valores de cada cartera (`portfolio_security.sort_order`), para colocar un valor nuevo donde se quiera: «Cambiar el orden de la cartera» en el cuadro, arrastrando o con flechas. Los valores sin posición conservan su sitio (`reorder` del motor). 🟡
- [x] **M1.10** Retoques tras la revisión: cabecera «Precios actualizados: DD/MM/AAAA HH:MM»; tarjeta «Capital aportado y reinvertido» (capital invertido) con «Solo aportación»; PADI neto sin retenciones; «Total» con el resultado en % sobre lo aportado; coste, valor, P/G, cobrado y por reinvertir sin decimales; precio medio y DPA con dos; cabecera «DPA (€)»; cabeceras en dos líneas; «Meses» y «Cambiar el orden» como enlaces a la derecha. 🟢

**Listado de movimientos (`/movimientos`)**

- [x] **M2.1** Repetir abajo el «X de X movimientos» y el botón «Nuevo movimiento». 🟢
- [x] **M2.2** Columnas más estrechas: «Capital invertido» y «Ganancias año» ocultables con un interruptor; las de cuentas, más compactas (fuente estrecha, menos separación); a la izquierda, cabecera «M.» para la moneda y descripción recortada con el texto completo al pasar el ratón. Quizá elegir qué cuentas se ven (no hecho: de momento se ven todas). 🟡
- [x] **M2.3** Edición de un movimiento en ventana emergente; al guardar se refrescan esa fila y las siguientes (acumulados). 🟡
- [x] **M2.4** Recordar si las «Métricas anuales y objetivos» se dejaron abiertas o cerradas (cookie `metricas`, un año; sin ella, cerradas solo en móvil). 🟢
- [x] **M2.5** Listado más compacto: la misma letra pequeña en todas las columnas, menos separación, descripción y tipo más cortos (completos al pasar el ratón), fecha con el año en dos cifras, cambio con cuatro decimales, «Imp. €» y códigos de cuenta en las cabeceras. A 1.500 px de ancho cabe entero con «Últimos movimientos». 🟢

## Mejoras pedidas por el propietario (2026-12-06)

- [x] **M3.1** Todas las fechas que se teclean, como año-mes-día: el campo de fecha del navegador salía como mes/día/año. Componente `DateInput` (diseño §6) en el alta y edición de movimientos, conciliación, cambios de dividendo, cierre de la selección, Ajustes y MyInvestor. 🟢
- [x] **M3.2** MyInvestor: en los dividendos sin evento, el dividendo por acción propuesto se puede cambiar, con el desglose recalculado al teclear; y se propone primero el de otro cobro del mismo valor anotado en la aplicación (el calendario es el de hoy, no el de la fecha del cobro). 🟡
- [x] **M3.3** MCP y API: `list_securities` (y `GET /api/v1/valores`) devuelven el calendario de dividendos vigente de cada valor (`dividendSchedule`: por mes, moneda y suma anual) y el dividendo estimado. Ninguno de los dos incluye extraordinarios: sirven para el PADI esperado en un año normal y para la RPD y los dividendos anuales de una compra. Desplegado el 8/12. 🟢
- [x] **M3.4** El dividendo anual estimado de un valor con calendario se recalcula con cada cambio del calendario (alta o corrección de versión, cambio de dividendo, borrado de uno u otro, importación de la hoja): suma de la versión vigente, en la moneda del valor. La migración 13 pone al día los existentes. 🟢
- [x] **M3.5** El `PATCH` de cambios de dividendo corrige también la fecha (`date`), con el cambio del BCE de la nueva y moviendo la versión del calendario que creó el cambio. Para la errata H17 (`AAPL`). 🟢
- [x] **M3.6** En la ficha del valor, enlace «Editar su calendario» junto al dividendo estimado. 🟢
- [x] **M3.7** Comentario explicativo de cada objetivo anual (`goal.note`, migración 14, hasta 1.000 caracteres), editable en Ajustes → Objetivos; en el listado de movimientos sale al pasar por encima de la métrica (ⓘ). 🟢
- [x] **M3.8** En las ventanas emergentes, Ctrl+Intro (⌘+Intro) pulsa el botón por defecto («Guardar»), marcado con `data-default`; convención en CLAUDE.md y diseño §6. 🟢
- [x] **M3.9** «Leer ahora» no leía: `refreshMarketIfStale` se quedaba bloqueada para siempre tras una llamada sin nada que leer (abrir la portada en la hora siguiente a una lectura), hasta reiniciar la máquina. Corregido, con prueba. Además, `/precios` enseña los tickers de la hoja que la última lectura no pudo usar (sin valor o sin precio válido) y cuántos precios guardó; el aviso «Sin precio» del cuadro enlaza a `/precios`. 🟢
- [x] **M3.10** Solapa «Próximos dividendos» en `/dividendos`: lo cobrado y lo previsto este mes y el siguiente, con la fecha de cobro real o estimada (la del mismo cobro hace un año, pasada al lunes si cae en fin de semana), aviso si la estimada ya pasó sin cobro y comparación con el año anterior como en la vista Mes (diseño §6). 🟡
- [x] **M3.11** Versión semántica en la cabecera, junto a «Salir» («v1.0.0»), con el *commit* y la fecha de despliegue al pasar el ratón; también en `/health`. Se sube en `package.json` con cada cambio desplegado (CLAUDE.md). Primera: 1.0.0. 🟢
- [x] **M3.12** MyInvestor: «Importar» fallaba con «La sesión ha caducado» tras unos minutos de revisión, porque lo descargado solo estaba en memoria y Fly.io para la máquina sin peticiones (o la reinicia un despliegue); además, la *cookie* duraba 30 minutos desde la entrada sin renovarse. La revisión pasa a la base (`import_review`, migración 15) y la *cookie* dura 7 días renovándose; el acceso a MyInvestor sigue en memoria, solo para descargar. 1.0.1. 🟡
- [x] **M3.13** MyInvestor: la aplicación entra siempre con el mismo identificador de dispositivo (`setting` `myinvestor.dispositivo`) en vez de uno nuevo cada vez, para que MyInvestor no vea un móvil desconocido en cada entrada y pida menos el captcha; el aviso del captcha propone esperar unas horas antes que el *script* local. 1.0.2. 🟢
- [x] **M3.14** API y MCP: alta de cambios de dividendo (`POST /api/v1/dividend-changes`, herramienta `record_dividend_change`) y del calendario sin cambio (`PUT /api/v1/securities/{ticker}/dividend-schedule`, herramienta `set_dividend_schedule`), por la misma vía que la ficha del dividendo (`saveSchedule`, que admite ahora una prueba sin guardar); borrado de cambios (`DELETE /api/v1/dividend-changes/{id}`, herramientas `get_dividend_changes` y `delete_dividend_change`), que deshace su versión del calendario. El calendario nuevo va siempre completo en `months` (se descartó dar solo el importe por pago: con pagos distintos se equivocaba). Pedido para anotar las subidas de `BMY` y `O` del 9/12 desde una sesión. 🟢
- [x] **M3.15** Rutas y parámetros de la API en inglés (`/securities`, `/dividend-changes`, `/portfolios/{portfolio}/state|operations|accounts`, `/operations/{id}`; `from`, `to`, `type`, `security`, `account`, `text`, `limit`, `date`), sin `v2` porque solo la usaban la *skill* `add_movement` y el propietario; una ruta desconocida da 404 en JSON remitiendo a la guía. 2.0.0. 🟢
- [ ] **M3.16** Sistematizar la API de cambios de dividendo. Pedido por el propietario el 2026-12-11: no le queda clara la diferencia entre un cambio de dividendo y un cambio de calendario. Hoy el `PUT …/dividend-schedule` puede cambiar el dividendo anual sin dejar constancia en el histórico, y sustituir la versión que creó un cambio sin que este se entere. Se propuso que el `PUT` no pudiera cambiar el anual salvo en la primera versión; el propietario prefiere no tocarlo hasta aclarar el modelo. 🟡
- [x] **M3.17** «Próximos dividendos» en el móvil: la tabla medía más de 1.000 px de ancho (66rem mínimo, con las notas); por debajo de 700 px se sustituye por una lista de una línea por cobro (fecha, valor e importe; debajo acciones × dividendo, el mismo mes del año anterior y la diferencia, y las notas). Lo ya cobrado va en verde (fecha e importe), como en rojo lo que debía haberse cobrado. 2.0.1. 🟢
- [x] **M3.18** «Próximos dividendos» pasa a ser la primera solapa de `/dividendos` y la que se abre sin cookie (la última elegida se sigue recordando). 2.0.2. 🟢
- [x] **M3.19** Retoques pedidos el 12/12: en «Próximos dividendos», la tabla cabe desde 700 px (columnas más estrechas, fecha sin año, cabeceras en dos líneas) y lo cobrado lleva un ✓ verde y lo no anotado pasada su fecha una ✗ roja, en vez del texto en verde, que se veía poco. En el móvil (hasta 700 px), el menú superior se pliega tras un botón de tres rayas, con la cartera a la vista; se cierra al cambiar de pantalla o con Esc. 2.0.3. 🟢
- [x] **M3.20** Pedido el 30/12: el menú «Dividendos» abre siempre «Próximos dividendos» (los demás enlaces internos van a su solapa: la portada al calendario, el guardado de un cambio a «Cambios»; sin `?vista=` se sigue abriendo la última). En el historial, «Tabla completa» y «Valor» acaban con una fila del total de toda la historia (en «Valor», también por acción si todos los años van en la misma moneda). 2.1.0. 🟢

## Aplazado

Tareas que el propietario ha decidido dejar para mucho más adelante; no se abordan sin que lo pida.

- [ ] **1.9 Alta rápida por lotes** (RF-06): fijar cuenta y tipo e introducir varias líneas seguidas, en cualquier orden de fecha. La entrada en cualquier orden ya funciona; falta solo la pantalla de alta rápida. 🟡

## Pendiente del propietario

- [x] Sustituir el secreto `FLY_API_TOKEN` por un token de despliegue limitado a la aplicación `investsheet` y revocar el de organización. Hecho el 2026-11-19.
- [x] Revisar en el informe de importación las filas con fechas fuera de orden (31 en la cartera principal, 16 y 2 en las otras). Solo dos eran erratas (H2).
- [x] Decidir si las carteras secundarias muestran el «capital invertido» con el resultado de los años cerrados, como la principal, o solo lo aportado. **Decidido: como la principal** (véase Decisiones).
- [x] Medir cuánto tarda el primer arranque tras un rato con la máquina parada. **Entre 5 y 10 segundos** (medido por el propietario el 2026-11-21).
- [x] Probar el alta de operaciones con unas cuantas reales. Hecho el 2026-11-21.
- [x] Tras desplegar la fase 2: en Ajustes → «Importar datos de la hoja», subir una copia de la hoja indicando la fecha de sus precios. Carga objetivos, precios, cambios, calendario de dividendos e histórico de cambios de dividendo sin tocar las operaciones.
- [x] Crear la hoja de precios según [hoja-precios.md](hoja-precios.md) y guardar su dirección en el secreto `PRICES_CSV_URL`.
- [x] Repasar el cuadro de cartera contra `Control cartera` (hecho por la sesión el 2026-11-19; véase C5, C6, C9 y C10 en las incidencias). Diferencias esperadas: el coste (FIFO y valores traspasados), el «capital aportado» (la hoja no cuenta la apertura de 2014) y los dividendos cobrados históricos (la hoja los copia a mano).
- [x] La compra del 9 de octubre de 2026 anotada con ticker `AMS` no entra en ninguna columna de la hoja: decidir a qué valor corresponde y corregirla en la aplicación (y en la hoja). Es Amadeus y ya tiene columna.
- [ ] Descargar la exportación de validación adjuntando la hoja y repasar la solapa «Diferencias»: debería mostrar solo las diferencias conocidas (ver más abajo).
- [x] Revisar nombre y broker de las cuentas. (Nombres de los valores e inactivos: hechos.)
- [x] ~~Poner al día las solapas de las carteras secundarias.~~ **Decidido**: las secundarias se llevan ya solo en la aplicación; el periodo en paralelo se valida solo contra `Log`.
- [ ] Añadir `BMY` y `GOOGL` a la hoja de precios (H15).
- [ ] Primera importación real desde MyInvestor (4.7), tras desplegar: si algo no cuadra, descargar lo bajado como JSON para revisarlo en la sesión.
- [x] Cambiar en la hoja la celda C4 de `SAN` por la fórmula `=C8/C3` (H16). Hecho el 2026-12-03.
- [x] Poner en la aplicación el calendario de `SHELL` en dólares (P11). Hecho el 2026-12-03.
- [x] Corregir en la hoja la fecha de las dos filas de marzo de 2021 (H2) y la celda del ticker de las filas de la incidencia H13 ([incidencias-migracion.md](incidencias-migracion.md)); en la aplicación las corrige la sesión por la API.

## Decisiones y hallazgos que conviene recordar

- **Capital invertido = aportaciones + resultado de los años cerrados, en todas las carteras**: a final de año se considera que las ganancias se reinvierten en la cartera. En el listado de movimientos se muestra en una sola columna. Las carteras secundarias se llevan solo en la aplicación y no se validan contra la hoja.

- **Coste por lotes FIFO** en todo el histórico; la plusvalía realizada se muestra aparte y no entra en las «ganancias del año».
- **Venta y recompra el mismo día = traspaso de valores**: los lotes conservan fecha y coste.
- **Modelo de datos**: operación = cabecera + efectos (`cash_leg`, `position_leg`). El motor solo entiende efectos, no tipos de operación.
- **Capital**: la hoja principal suma al capital invertido el resultado de cada año cerrado; las secundarias no. El motor calcula las dos magnitudes.
- **Diferencias conocidas con la hoja** (la lista completa y al día está en [incidencias-migracion.md](incidencias-migracion.md)): el resultado de 2025 y, desde enero de 2026, el capital invertido de la cartera principal difieren en el neto de las primas de las dos opciones de 2025; 0,34 € en capital desde julio de 2022 (a una fila de la hoja le falta una fórmula) y el coste de los valores traspasados.
- **Alta de operaciones** (1.8), reglas tomadas de cómo quedaron los datos importados:
  - El cambio es siempre «unidades de la moneda por euro». Importe y retenciones van en la moneda de la operación y los gastos en la de la cuenta. Una cuenta en divisa solo admite operaciones en su moneda.
  - Los **gastos de una compra forman parte del coste** del lote (y además restan del resultado del año), como en la hoja.
  - Si se teclea el total abonado o cargado en la cuenta, los gastos son la diferencia: es la forma de cuadrar céntimos con el broker.
  - La **venta de derechos rebaja el coste reducido** en su importe bruto solo si no lleva retención. Con retención se considera un dividendo y no rebaja coste (decisión del propietario).
  - La **devolución de prima** rebaja siempre el coste reducido y no lleva retención (el formulario no la pide).
  - Las **opciones** (`VENTAOPCION`, `COMPRAOPCION`, valen para *put* y *call*): la prima es renta del año al cobrarla y renta negativa al pagarla. No se llevan como posición: un vencimiento no se anota, un cierre anticipado es la operación contraria y un ejercicio es una compra o venta normal. La hoja anotaba la prima como compra; la migración 3 y el importador convierten las dos operaciones de 2025.
  - En un cambio de divisa se teclea lo que sale y lo que entra de verdad en cada cuenta; los gastos, en euros, son informativos y ya van incluidos en esos importes.
  - Las operaciones **importadas** conservan sus efectos al editarlas (solo cambian fecha, descripción y notas) salvo que se marque «recalcular». Las nuevas guardan los campos tecleados en `operation.input_json` y siempre se regeneran.
  - Las validaciones comparan el registro recalculado con y sin el cambio: solo bloquea o avisa lo que el cambio empeora, no los avisos que ya traía el histórico.
- **Exportación de validación** (1.12):
  - La comparación con la hoja no va fila a fila (el orden dentro del día y las filas de cierre no coinciden): se comparan los importes sumados por fecha, los acumulados al cierre de cada fecha en que la hoja está ordenada y las métricas de la cabecera. Una diferencia que se arrastra solo aparece cuando cambia, y las que siguen vivas se listan al principio como «diferencia vigente».
  - La hoja reinicia las ganancias del año en filas elegidas a mano: el 31 de diciembre y el 1 de enero se admite que lo haya hecho o no.
  - Con la hoja adjunta, las columnas (cuentas, valores, años de la cabecera) se toman de ella; sin ella se usa la disposición conocida (`MAIN_LOG_TICKERS`).
  - Con la hoja de noviembre de 2026 solo salen las diferencias ya conocidas: las de la lista anterior, la apertura de 2014 (la hoja no la anota como aportación) y el coste de los valores traspasados.
  - El libro se escribe en flujo (`WorkbookWriter`): montarlo entero en memoria necesitaba más de los 512 MB de la máquina; así el pico queda en unos 240 MB.
- **Objetivos anuales** (1.14):
  - Métricas con objetivo: las seis de la cabecera de la hoja. Se guardan en `goal` con las claves `capital`, `gross`, `fees`, `grossYield`, `netYield` y `purchases`; una métrica sin fila no tiene objetivo y no se muestra.
  - El de **gastos es un tope**: va bien mientras lo gastado no supere la parte del año transcurrida; en las demás, al revés.
  - El año transcurrido se mide por días (la hoja lo hacía por meses completos).
  - El importador anota los objetivos de la cabecera en el año del último movimiento del libro, no en el que digan los rótulos, que en los registros secundarios están desfasados.
- **Fase 2**:
  - El cuadro usa el **coste reducido** para precio medio, P/G y YOC, como la hoja; el «% recuperado» va sobre el coste de compra.
  - «Capital aportado» es aportaciones menos retiradas según el registro; el resultado total es valor de mercado + liquidez − capital aportado.
  - Con los datos de la hoja de noviembre de 2026 el cuadro da el mismo valor de mercado, liquidez, PADI bruto y neto y tipo de retención que `Control cartera`.
  - **Hoja de precios**: tiene configuración regional estadounidense (fórmulas con coma, fechas mes/día/año). La columna D va con formato `aaaa-mm-dd`; si se pierde, el lector acepta las barras en los dos órdenes y toma la lectura más reciente que no sea futura. `BIPC` tiene la cotización parada desde el 20/11/2026 (probable cambio de ticker); no está en cartera.
- **Peniques**: precios y dividendos de Londres llegan en `GBX`; se convierten a libras al leerlos (hoja antigua y hoja de precios) y dentro todo va en `GBP`.
  - Un **precio a mano** no lo pisa la hoja de precios ese mismo día; al día siguiente vuelve a mandar la hoja.
  - La importación de datos de la hoja **nunca pisa**: solo añade precio o cambio a quien no tenga uno de esa fecha o posterior, calendario al valor que no tiene ninguno, cambios de dividendo si no hay ninguno anotado y objetivos a la cartera que no los tiene ese año.
  - El calendario importado entra en vigor en la fecha de los precios de la hoja: el PADI de fechas anteriores no se puede reconstruir, solo los cambios.
  - **Fallo de importación corregido**: cinco compras con el ticker mal tecleado (`REE`, `HCP`, `3M`) se habían importado dos veces, una en el valor bueno y otra en uno fantasma. La migración 7 borra el lote sobrante y el importador ya no lo crea.
- **Cambios de dividendo con fecha pasada**: el calendario «de antes» es el vigente en la fecha del cambio o, si la fecha es anterior a todas las versiones, la primera (el calendario importado lleva la fecha de la importación aunque ya regía antes). Al guardar se quitan las versiones posteriores seguidas que repetían ese calendario anterior, porque lo volverían a poner; quedan en la auditoría y se reponen si se borra el cambio. Borrar un cambio quita también la versión del calendario que anotó. En la ficha del dividendo se puede borrar una versión suelta. El tipo de cambio en blanco es el del BCE de la fecha del cambio (o el último día hábil anterior). Fallo encontrado por el propietario el 2026-11-21 con `O`.
- **Cartera en uso**: se elige en la barra superior y queda recordada en una *cookie* (`src/hooks.server.ts` la deja en `locals.portfolioId`). Un parámetro `cartera` en la dirección manda sobre ella y pasa a ser la recordada; los formularios lo llevan en su dirección de envío para que una pestaña antigua guarde siempre en la cartera que mostraba. Las cargas que dependen de la cartera leen ese parámetro para repetirse al cambiarla.
- **API**: escritura directa (decisión del propietario), sin propuestas pendientes de confirmar; la red de seguridad es la simulación (`dryRun`), las validaciones y el registro de auditoría. Solo se entra con su token, nunca con la sesión del navegador.
- **Fly.io**: región `cdg` (Madrid está retirada). La máquina se para sola sin tráfico.
- **SvelteKit 3** cambia nombres respecto a versiones anteriores: alias `#lib` (no `$lib`), `$app/env` (no `$app/environment`), tipo `Handle` en `@sveltejs/kit/hooks`, y `redirect` no admite destinos externos.

## Diario de sesiones

| Fecha | Hecho |
|---|---|
| 2026-11-15 | Análisis de la hoja, especificación 1.0 y diseño. Tareas 1.1 a 1.7: motor, importador, listado, inicio de sesión, copia manual y primer despliegue. Datos históricos cargados en producción. |
| 2026-11-16 | Tarea 1.8: generación de efectos por tipo de operación, escritura con auditoría, formularios de alta y edición, borrado, orden dentro del día y validaciones. Migración de esquema 2 (`input_json`). |
| 2026-11-16 | Regla de la venta de derechos: solo rebaja el coste reducido si no lleva retención. |
| 2026-11-16 | Opciones: la prima pasa a ser renta del año; tipos genéricos de venta y compra de opción; migración de esquema 3. Confirmada la regla de gastos de compra dentro del coste. |
| 2026-11-16 | Devolución de prima sin retención. Tarea 1.18: API JSON con token para consultar y anotar operaciones desde un asistente. |
| 2026-11-16 | Duplicar movimientos desde el listado y tipo de cambio inverso en el formulario. |
| 2026-11-16 | Periodos en el listado de movimientos, con «últimos movimientos» por defecto. |
| 2026-11-16 | Tareas 1.10, 1.12 y 1.13: mantenimiento de cuentas y valores, exportación de validación con solapa de diferencias, conciliación de saldos (migración de esquema 4), acumulados fijos, vista de móvil y lo más reciente a la vista. |
| 2026-11-16 | La cartera queda fija: se elige en la barra superior y se recuerda entre visitas; desaparece el selector de cada pantalla. |
| 2026-11-16 | Formato de importes: separador de miles siempre (salvo en campos de entrada) y sin mezclar código y símbolo de moneda: código en las pantallas de entrada, símbolo en los listados. Norma añadida a `CLAUDE.md`. |
| 2026-11-16 | Tres totales numéricos de `Control cartera` se habían importado como valores: el importador ya solo acepta textos con forma de ticker y la migración 5 los borra. |
| 2026-11-16 | Fusionado en `main` lo pendiente de la rama. La tarea 1.9 (alta rápida por lotes) queda aplazada por decisión del propietario. |
| 2026-11-16 | Tarea 1.14: objetivos anuales por cartera, con edición en Ajustes, consecución en el listado de movimientos e importación desde la cabecera de la hoja. |
| 2026-11-16 | Fase 2, tareas 2.1 a 2.6: precios (hoja publicada y a mano), tipos de cambio del BCE con sugerencia en el formulario, calendario y cambios de dividendo, cuadro de cartera e importación de los datos de `Control cartera` y `Variación divs`. Corregida la duplicación de cinco compras importadas (migración 7). |
| 2026-11-16 | Fusionadas en `main` la tarea 1.14 y la fase 2. Nuevo fichero de incidencias de la migración y grado de avance por requisito en la especificación. |
| 2026-11-19 | El propietario ha importado en producción los datos de la hoja (Ajustes → «Importar datos de la hoja») y ha creado la hoja de precios. En curso: comprobaciones en producción, revisión de datos maestros y cambio del token de despliegue. |
| 2026-11-19 | Creada la hoja de precios en Drive y configurado `PRICES_CSV_URL`; activada la API con `API_TOKEN` en Fly y el mismo token como secreto de red del entorno de Claude Code, comprobado con `GET /api/v1`. |
| 2026-11-19 | Corrección de valores: una operación importada puede cambiar de valor sin recalcularse (formulario y API, con `keepEffects`); borrado de valores sin usos (Ajustes y API) y `PATCH /api/v1/valores/{ticker}`. Decididos el capital de las secundarias (como la principal) y que las secundarias ya no se validan contra la hoja. |
| 2026-11-19 | Desplegado lo anterior (lanzado a mano: los *push* desde la sesión no disparan la acción). En producción, por la API: corregido el valor de 41 operaciones de H13, borrados 7 valores erróneos, puestos los nombres de los valores y marcados como inactivos los que ya no se siguen (todos los sin posición salvo `GIS`). |
| 2026-11-19 | Corrección de monedas mal anotadas en operaciones importadas (`keepEffects` con `currency`) y en cambios de dividendo (`/api/v1/cambios-dividendo`); retenciones en el `PATCH` de valores. Desplegado y aplicado: 7 dividendos (H14), 3 cambios de dividendo (H11), dos fechas de marzo de 2021 pasadas a mayo (H2) y ficha de `BMY` y `GOOGL` (H15). Estado de la migración resumido al principio de `incidencias-migracion.md`. |
| 2026-11-19 | El propietario ha corregido en la hoja las filas de H2 y H13 y ha puesto nombre a las cuentas. Siguiente sesión: comparar el cuadro de cartera con `Control cartera` valor a valor (P6, P7) con una hoja puesta al día. |
| 2026-11-19 | Tarea 3.2: selección mensual en `/seleccion` con importación de la solapa `Selección` y su histórico; zona (España, EE. UU., resto del mundo), *tier*, precio objetivo y dividendo estimado en la ficha del valor; orden por defecto de los valores de cada cartera según `Control cartera`. Migración 8. Marcados los pasos del propietario de 1.18, 2.2 y 2.3. |
| 2026-11-19 | Comparado el cuadro de cartera con `Control cartera` de la hoja del día (P6): acciones y dividendo previsto coinciden; capital aportado, coste y cobrado difieren por causas conocidas (C5, C6, C9, C10). Pendiente decidir qué cuenta como cobrado (P10). |
| 2026-11-19 | «Cobrado» y «% recuperado» del cuadro suman también devoluciones de prima y ventas de derechos (decisión P10); el motor los lleva aparte (`returnsGross`), sin tocar «Por reinvertir». |
| 2026-11-19 | El propietario ha cambiado `FLY_API_TOKEN` por un token de despliegue limitado a la aplicación. |
| 2026-11-20 | Tarea 1.15: aplicación instalable (manifiesto e iconos; Chromium no da ningún error de instalabilidad). Selección: variación coloreada según los umbrales y evolución del precio de cada valor en las revisiones, con gráfico desplegable. |
| 2026-11-20 | Fusionado en `main` y desplegado (el *push* desde la sesión lanzó la acción por sí solo). |
| 2026-11-21 | Lista de mejoras del propietario (M1.x, M2.x). Hechas M1.1 a M1.6 en el cuadro de cartera: cabecera con la hora de la última lectura de precios, tarjetas reordenadas con «Total» y sin «P/G», peso equiponderado en un (i) de la columna «Peso», columnas «Precio» y «YOC» movidas. M2.4: el listado de movimientos recuerda si las métricas anuales están abiertas. M1.7: desde cada valor de la cartera, su ficha en ventana emergente (`SecurityDialog`, también en Ajustes → Valores; con Ctrl se abre la página) y sus movimientos de todos los años (`/movimientos?periodo=todos&valor=TICKER`); la ficha admite el ticker en la dirección. Fusionado en `main`. |
| 2026-11-21 | M1.8, M1.9 y M2.1 a M2.3: columnas de meses y detalle del DPA en el cuadro; edición del orden de la cartera; en movimientos, barra repetida abajo, columnas más estrechas con «Capital invertido» y «Ganancias año» ocultables (cookie `acumulados`) y edición en ventana emergente (`OperationDialog`, que reutiliza `OperationEditor` de la página del movimiento). Fusionado en `main`. |
| 2026-11-21 | Retoques del propietario: M1.10 (tarjetas, redondeos y cabeceras del cuadro) y M2.5 (listado de movimientos más compacto). Añadida a `CLAUDE.md` la frase sobre la responsabilidad de Claude en el diseño. Fusionado en `main`. |
| 2026-11-21 | El propietario ha probado el alta de operaciones reales y medido el primer arranque con la máquina parada: entre 5 y 10 segundos. |
| 2026-11-21 | Actualizado el estado del plan y el diseño (§6: ventanas emergentes y preferencias en *cookies*) para empezar la siguiente sesión con el contexto limpio. |
| 2026-11-21 | Corregidos los cambios de dividendo con fecha anterior al calendario importado (salía «de 0 a…» y el calendario importado seguía mandando); borrar un cambio deshace su versión del calendario; versiones borrables en la ficha; la pista del tipo de cambio es la de la fecha del cambio. Fusionado en `main`. |
| 2026-11-21 | Skill `add_movement` (`.claude/skills/`) para anotar operaciones por la API sin leer la documentación. Retenciones de las cuentas extranjeras (DEGIRO, DEGIRO2, IBUSD, IBEUR): las importadas solo guardan el total, sin reparto entre origen y destino, así que no hay datos que cambiar; el «destino» que se ve al editarlas es solo lo que propone el formulario. |
| 2026-11-21 | Cuentas de broker extranjero (migración 9, `account.foreign_broker`, marcada en DEGIRO, DEGIRO2, IBUSD e IBEUR y editable en Ajustes → Cuentas): al editar un dividendo importado de esas cuentas se propone su retención en origen, y en el alta el formulario ya no sugiere retención en destino. Fusionado en `main`. |
| 2026-11-22 | Selección: manejo con el teclado (pulsar una fila la selecciona; `j`/`k` cambian de fila, `Ctrl+j`/`Ctrl+k` la mueven, `c` copia su línea, `g` abre su gráfico, `Esc` quita la selección), botón «copiar» en cada línea, raya donde caerá la fila al arrastrar; sin la columna Máximo (el invertido sale en naranja cerca del máximo y en rojo por encima, sin decimales); gráfico pequeño de los últimos 24 meses con rayas de principio de año y grande de hasta 5 años; las compras del valor se marcan con una raya morada en los dos, y en el grande con las acciones y el total. Fusionado en `main`. |
| 2026-11-22 | Node 26 (la LTS actual) en la imagen y en la comprobación del despliegue, y `actions/checkout` y `actions/setup-node` en v7 (quita el aviso de Node 20). `@types/node` pasa a dependencia directa: solo llegaba como opcional de otro paquete y el npm de Node 26 no la instala. Desplegado y respondiendo. |
| 2026-11-22 | Selección, gráfico grande: rótulo de cada compra con acciones, precio por acción y total, rayas de principio de año, y debajo la tabla de las 24 últimas variaciones de revisión a revisión con los colores de la hoja (`reviewVariations` en el motor). |
| 2026-11-22 | Selección: invertido en miles con un decimal (`kilo` en `format.ts`), RPD de más del 5 % en negrita, filas más compactas y flechas de orden alineadas y con borde. |
| 2026-11-22 | Selección: el ticker (y la tecla `e`) abre la ficha del valor en ventana emergente; al recargar los datos se conserva el orden sin guardar (antes se perdía al editar, quitar o añadir un valor). |
| 2026-11-22 | Selección: la tabla de variaciones lleva el precio bajo cada porcentaje, y al abrir el gráfico de un valor la página se desplaza para que se vea entero. |
| 2026-11-22 | Servidor MCP local (`scripts/mcp.ts`) para Claude Code: anotar, corregir y consultar operaciones, dividendos cobrados por periodo y gráficos SVG. |
| 2026-11-22 | Tarea 1.19: el servidor MCP pasa a la aplicación (`/mcp`) con OAuth propio (registro dinámico, PKCE S256, tokens con hash, refresco con rotación; migración 10) y Ajustes → Conectores para revocar. Herramientas en inglés y sin la de gráficos (los dibuja quien llama); se retira el servidor local. La comprobación de origen pasa de SvelteKit a `hooks.server.ts` para admitir el canje de tokens. Probado el flujo completo con la versión compilada. |
| 2026-11-26 | Desplegada la 1.19 en producción (migración 10): metadatos, registro y `/mcp` responden; la sesión de Claude Code en la nube usa ya el conector con el `API_TOKEN` inyectado por el proxy. |
| 2026-11-26 | `/dividendos` en solapas (cambios, calendario e historial) y tarea 4.3: historial de cobros con evolución, comparación mensual con su texto, cobros por valor y tabla completa. Los cobros incluyen ventas de derechos y devoluciones de prima. Comparado con la columna BL de `Control cartera` (C11). Fusionado en `main` y desplegado. |
| 2026-11-27 | Retoques del historial de dividendos: la vista Mes deja de compararse con el trimestre anterior (texto y columnas) y la tabla completa ordena los valores como la cartera (`sort_order`), no por su posición en el cuadro. |
| 2026-11-27 | Cartera: la tarjeta de capital muestra en grande lo aportado y debajo lo que incluye la reinversión; tarjeta nueva con el cambio $/€ y debajo el resto de monedas (BCE). Ajustes enlaza con Precios, y Precios guarda la dirección de edición de la hoja (`prices_sheet_url`) para el botón «Abrir hoja de precios». |
| 2026-11-30 | `diseno.md` puesto al día con el código: capas, módulos del motor, migraciones 2 a 10 y tablas OAuth, rutas reales, gráficos SVG propios, precios y cambios a demanda, secretos y despliegue; lo que falta va marcado como pendiente con su tarea. El plan de la fase 1 se sustituye por un enlace a este fichero. |
| 2026-12-03 | Tarea 4.7 anotada: importación desde MyInvestor contra su API. Corregida la fecha de los precios: la hoja de precios es estadounidense (mes/día/año) y se leía como día/mes/año, de modo que desde el 1 de diciembre los precios nuevos se guardaban en enero, febrero y marzo y el último precio se quedaba en el 1/12. El lector elige el orden con sentido (la lectura más reciente que no sea futura) y la migración 11 devuelve a su día los precios ya guardados. |
| 2026-12-03 | Plan: la 1.11 pasa a la fase 3 y la 1.16 se cancela; las notas de la 4.7 salen del plan a [myinvestor.md](myinvestor.md). |
| 2026-12-03 | Tarea 4.7: importación desde MyInvestor contra la API de su aplicación (cliente, propuestas cruzando movimientos con dividendos y órdenes, alta de las elegidas, script de descarga para cuando pida captcha; migración 12 con `operation.external_ref` y `security.isin`). Probada con datos inventados; falta la primera importación real. |
| 2026-12-03 | Tarea 2.7: la exportación de validación añade una solapa por cartera con la disposición de `Control cartera` y, con la hoja, «Diferencias cartera» con su incidencia conocida. Con la hoja, usa sus precios y cambios. Contra la hoja real, todas las diferencias tienen incidencia (nuevas C12, C13 y H16). |
| 2026-12-03 | Fusionadas en `main` y desplegadas la 2.7 y la 4.7 (migración 12). El propietario corrige H16 en la hoja. |
| 2026-12-03 | El propietario pone el calendario de `SHELL` en dólares (P11). La exportación de `Control cartera` escribe el calendario en la moneda de la columna, como la hoja; con eso desaparece C13 y todas las diferencias con la hoja tienen incidencia. |
| 2026-12-03 | Primera importación real desde MyInvestor: el acceso y la descarga funcionan, pero los dividendos llegan sin retenciones. El filtro por fechas de los eventos no admitía fechas en milisegundos, y un fallo al bajar el detalle se perdía sin aviso. Ahora la descarga guarda todos los eventos y cada dividendo sin desglose explica por qué. Pendiente de ver la causa con los datos reales. |
| 2026-12-04 | MyInvestor: casilla en la cabecera para marcar o desmarcar todas; el valor elegido para un nombre de MyInvestor se recuerda (los abonos de dividendo no traen ISIN si no se cruzan con su evento), se puede cambiar siempre y rellena las filas del mismo nombre. |
| 2026-12-04 | MyInvestor, con la primera descarga real: el concepto de los dividendos lleva los títulos y no se cruzaba con el evento; los eventos solo cubren los últimos meses, así que el resto de dividendos se estiman (valor por el nombre en otros eventos u órdenes, dividendo del calendario y retenciones de MyInvestor: 19 % en destino sobre el bruto menos la de origen) y quedan para revisar. Anulaciones emparejadas y fuera; vencimientos de depósito partidos en intereses y capital; botón para recalcular con los valores elegidos. Con la descarga real, todos los dividendos salen con desglose salvo uno de un valor que la copia local no tiene. |
| 2026-12-04 | MyInvestor, decisiones del propietario: intereses de la cuenta con la retención del 19 % calculada; depósitos como traspasos a una cuenta de depósitos de la cartera (apertura y devolución del capital, con los intereses aparte); los dividendos calculados lo dicen en sus notas. `myinvestor.md` describe ahora qué trae la descarga y cómo se trata cada movimiento. API: alta de cuentas (`POST /api/v1/carteras/{cartera}/cuentas`). |
| 2026-12-04 | Desplegado; creada por la API la cuenta `DEPMYINV` («Depósito Myinv», EUR) en las dos carteras secundarias, para los depósitos de MyInvestor. El propietario borra el dividendo importado sin retenciones para reimportarlo. |
| 2026-12-03 | El propietario da a la columna D de la hoja de precios el formato `aaaa-mm-dd`; `hoja-precios.md` lo pide así. La lectura con barras se conserva por si se pierde el formato. Fusionado en `main` y desplegado (migración 11); el propietario comprueba que el cuadro y la selección ya muestran los precios del día. |
| 2026-12-06 | M3.1: las fechas se teclean siempre como año-mes-día con el componente `DateInput` (campo de texto con guiones automáticos, validación y botón de calendario), porque el campo de fecha del navegador seguía el idioma del sistema (mes/día/año). M3.2: en los dividendos de MyInvestor sin evento, el dividendo por acción se puede cambiar en la pantalla (desglose recalculado al momento con `dividendBreakdown`, guardado en la sesión al recalcular o importar) y se propone primero el de otro cobro del mismo valor anotado en otra cuenta; el bruto se redondea sin el error de coma flotante. Caso del propietario: un cobro de enero calculado con el cambio del BCE daba un dividendo por acción algo menor que el real, y el calendario tenía ya el dividendo actual. Fusionado en `main` y desplegado el mismo día. |
| 2026-12-07 | M3.3: `list_securities` del MCP y `GET /api/v1/valores` devuelven el calendario de dividendos vigente (`dividendSchedule`) y `dividendEstimate`. Motivo: al resumir unas compras, el MCP no daba el dividendo previsto y se tomó de los últimos cobros, que incluyen extraordinarios; el propietario prefiere el calendario, que los excluye. Corregida también la descripción de las retenciones (van en fracción, no en %). |
| 2026-12-08 | Despliegue atascado: las ejecuciones de `desplegar.yml` del 7/12 se quedaron en «queued» sin crear trabajos, y GitHub no deja cancelarlas ni borrarlas («has not been queued yet»). Se deshabilita ese flujo y se sustituye por `desplegar-fly.yml`, igual pero con otro grupo de concurrencia (`desplegar-fly`), por si las atascadas bloqueaban el grupo `desplegar`: el flujo nuevo arrancó al momento y desplegó M3.3. M3.4: `syncDividendEstimate` iguala el dividendo estimado al calendario vigente al cambiarlo, y la migración 13 hace lo mismo con los existentes (había estimados antiguos en valores con calendario). M3.5: `updateChange` sustituye a `updateChangeCurrency` y admite `date`. M3.6 y M3.7: enlace al calendario en la ficha del valor y comentario de los objetivos (`goal.note`). El propietario probó la importación de MyInvestor con una segunda cuenta (la de otra persona de la familia) y funcionó sin problemas. |
| 2026-12-11 | Consulta: aviso «Sin precio» de REP en una cartera tras añadirlo a la hoja de precios; la ficha estaba bien (`BME:REP`, EUR), así que el precio aún no se había leído (la portada solo relee la hoja si la última lectura tiene más de una hora; Google tarda unos minutos en publicar el CSV). M3.8: Ctrl+Intro en las ventanas emergentes. |
| 2026-12-11 | El propietario ve que «Leer ahora» no cambia la hora de la última lectura. Causa: en `refreshMarketIfStale`, si no había nada que leer, la función `async` terminaba (y ponía `running = null`) antes de que se le asignara su promesa, así que `running` quedaba con una promesa resuelta y ninguna llamada posterior volvía a leer hasta reiniciar la máquina. Bastaba abrir la portada durante la hora siguiente a una lectura. M3.9 (corrección y tickers no leídos en `/precios`) y M3.10 (solapa «Próximos dividendos»). M3.11: versión semántica en la cabecera; se empieza en la 1.0.0, que incluye M3.8 a M3.11. Fusionado en `main` y desplegado: `/health` responde `ok 1.0.0 6f90699`. |
| 2026-12-11 | Documentación al día con la 1.0.0: estado del plan, comprobación del despliegue con `/health`; en la especificación, la decisión sobre los próximos dividendos y el grado de avance (fecha, RF-38 y resumen por fases). |
| 2026-12-11 | M3.12 (1.0.1): el propietario ve «La sesión ha caducado: vuelve a descargar» al importar de MyInvestor tras 5 o 10 minutos de revisión. Causa: la descarga solo estaba en memoria y Fly.io para la máquina sin peticiones. La revisión se guarda en la base (migración 15). Probado reiniciando el servidor entre la carga de una descarga inventada y la importación. |
| 2026-12-11 | Tras desplegar la 1.0.1, MyInvestor pide captcha al entrar (`SECURITY_001`); la entrada no había cambiado. Causa probable: dos entradas en el día, cada una como dispositivo nuevo desde la IP de un centro de datos. M3.13 (1.0.2): identificador de dispositivo fijo, como hace finanze. Sin forma de comprobar desde aquí si basta: se verá en la próxima entrada. |
| 2026-12-11 | Plan al día para retomar en otra sesión: estado con la 1.0.2, el conector MCP en uso y lo pendiente de MyInvestor (comprobar el captcha con el dispositivo fijo). |
| 2026-12-11 | M3.14 y M3.15: alta y borrado de cambios de dividendo y alta de calendario por la API y el MCP, con prueba sin guardar; rutas de la API en inglés. 2.0.0, desplegada y usada para anotar las subidas de `BMY` y `O`. Anotada la M3.16 (sistematizar la API de cambios de dividendo). |
| 2026-12-12 | M3.17 (2.0.1): «Próximos dividendos» salía con la tabla muy ancha en el móvil; ahora es una lista por debajo de 700 px, y lo ya cobrado va en verde en las dos vistas. Comprobado con Playwright a 390 y 1.280 px. Fusionado en `main` y desplegado. |
| 2026-12-12 | M3.18 (2.0.2): a petición del propietario, «Próximos dividendos» es la primera solapa de `/dividendos`. Fusionado en `main` y desplegado. |
| 2026-12-12 | M3.19 (2.0.3): iconos ✓ y ✗ en los próximos dividendos, tabla más estrecha entre 700 y 1.100 px y menú de tres rayas en el móvil. Comprobado con Playwright a 390, 800 y 1.280 px. Fusionado en `main` y desplegado. |
| 2026-12-13 | `diseno.md` al día con las 2.0.1 a 2.0.3: orden de las solapas de dividendos, menú plegado y listas del móvil, iconos de los próximos dividendos. |
| 2026-12-30 | M3.20 (2.1.0): menú «Dividendos» a «Próximos dividendos» y total de toda la historia en «Tabla completa» y «Valor» del historial. Comprobado con Playwright sobre datos inventados. Skill `add_movement` al día con la API en inglés (rutas `/operations/{id}`, `{portfolio}`, cuentas `DEPMYINV`); sin fecha dictada, pregunta en vez de poner la de hoy. Fusionado en `main` y desplegado. |
| 2027-01-01 | Tarea 4.5 (2.2.0): solapa «Análisis crecimiento» en `/dividendos`, con selector de año (por defecto el último completo), bruto o neto, resumen, tabla por valor ordenable y resumen de todos los años (`src/lib/engine/growth.ts`). Método propuesto al propietario: emparejar cobro a cobro con el año anterior y separar arrastre y tipo de cambio; el método por acciones medias se descartó porque toma por orgánico un año con cobros parciales. Comprobado con Playwright sobre datos inventados a 390 y 1.280 px. Fusionado en `main` y desplegado: `/health` responde `ok 2.2.0 59544c2`. |

## Ideas para más adelante

- [ ] **Separar el capital invertido en aportaciones y capital reinvertido** (resultado de los años cerrados), para consultarlo aparte. En el listado de movimientos sigue siendo una sola columna. 🟢
