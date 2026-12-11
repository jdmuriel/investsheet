# Importación desde MyInvestor

Notas de diseño de la tarea 4.7 del [plan](plan.md). Forma parte del [diseño](diseno.md).

## Por qué contra la API

Ninguna exportación de MyInvestor trae el desglose de los dividendos: el `salida.xls` de Inversis («Consulta de operaciones») y los movimientos de la cuenta solo dan el neto, y no llegan correos del cobro de dividendos. La API interna de la aplicación de MyInvestor sí lo da. **Es una API no documentada y puede cambiar sin aviso**: si un día falla, lo primero es comparar con la referencia de abajo.

- Referencia: [finanze/finanze](https://github.com/finanze/finanze), `finanze/infrastructure/client/entity/financial/myinvestor/v2/` (`myinvestor_client.py` para el inicio de sesión y las llamadas, `myinvestor_fetcher.py` para el cruce y la comprobación bruto − retenciones = neto). Su licencia es AGPL: sirve para conocer la API, no para copiar código.
- Otras fuentes vistas, sin retenciones o solo para compras y ventas: [fleveque/dividend-portfolio](https://github.com/fleveque/dividend-portfolio) (dividendos netos desde `salida.xls`), [blastik/myinvestor-importer-addon](https://github.com/blastik/myinvestor-importer-addon) (movimientos y fondos de Inversis) e [IgnacioMurubeCrego/myInvestor-Email-Processor](https://github.com/IgnacioMurubeCrego/myInvestor-Email-Processor) (correos de compra y venta, que sí traen retención en origen y destino).

## Piezas

| Pieza | Fichero | Qué hace |
|---|---|---|
| Motor | `src/lib/engine/myinvestor.ts` | De lo descargado (`MiSnapshot`) a operaciones propuestas con los campos del formulario de alta. Puro, con pruebas |
| Cliente y alta | `src/lib/server/myinvestor.ts` | Llamadas a la API, sesiones de importación (acceso en memoria, revisión en la base), propuestas con los datos de la base y alta de las elegidas |
| Pantalla | `src/routes/ajustes/myinvestor/` | Ajustes → «Importar desde MyInvestor»: entrar, elegir cuenta y fechas, revisar y guardar. `datos/` descarga lo bajado como JSON |
| Script | `scripts/myinvestor.ts` (`npm run myinvestor -- salida.json [desde] [hasta]`) | La misma descarga desde el ordenador de casa, a un JSON que se sube en la pantalla |

Esquema (migración 12): `operation.external_ref` (referencia del movimiento de origen, única) y `security.isin` (única). Las operaciones importadas llevan `source = 'myinvestor'`, sus campos en `input_json` como las tecleadas, y en las notas el concepto de MyInvestor.

## Flujo

1. **Acceso**. `POST /login/api/v2/auth/token` con `customerId` (DNI o NIE) y `password`. Respuestas:
   - 200: `payload.data.accessToken`, que va como `Authorization: Bearer` en lo demás.
   - 202 con `otpId` y `signatureRequestId`: MyInvestor ha mandado un SMS; se repite la llamada añadiendo `otpId`, `signatureRequestId` y `code`.
   - 202 con `pendingSignatureMethods` que incluye `OTP_SMS`: se pide el SMS con `POST /signature/api/v3/public/signature/{id}?method=OTP_SMS` (devuelve `signatureId`), se valida con `POST …/{id}/validate/{signatureId}` y `{code}` y se vuelve a pedir el token.
   - 400: credenciales o código incorrectos. 403 con `status.code = SECURITY_001`: pide captcha (ver más abajo).
   - Cabeceras: `x-device-id` (un UUID que se crea la primera vez y se repite siempre, guardado en `setting` como `myinvestor.dispositivo`; el *script* local usa uno nuevo cada vez), `x-myinvestor-app: version=…,platform=web`, `Origin` y `Referer` con la dirección de la API.
2. **Cuentas**. `GET /cperf-server/api/v2/cash-accounts/self` (activas y de tipo `CASH_ACCOUNT`) y `GET /cperf-server/api/v2/securities-accounts/self-basic`, que se unen por `cashAccountId`. La cuenta de la aplicación elegida para cada una se recuerda en `setting` (`myinvestor.cuenta.<id>`).
3. **Movimientos de la cuenta**. `GET /cperf-server/api/v2/cash-accounts/{accountId}/flows?dateFrom=AAAAMMDD&dateTo=AAAAMMDD` (o `/account/api/v3/account/{accountUuid}/flows` con `AAAA-MM-DD` si la cuenta tiene `accountUuid`), por tramos de dos meses. Si el periodo es antiguo responde con `signatureRequestId`: hay que aprobarlo en la aplicación del móvil (`POST /signature/api/v3/signature/{id}?method=INAPP`, se consulta con `GET /signature/api/v3/signature?signatureRequestId=`) y repetir la petición del periodo entero con la cabecera `x-signature-id`.
4. **Dividendos**. `GET /broker/v2/financial-events?accountId={valores}`. Se guardan todos los eventos, para poder ver en la descarga qué devuelve MyInvestor; las fechas pueden venir como texto o en milisegundos. Los de tipo `DE` del periodo se completan con `GET /broker/v2/financial-events/{eventId}?accountId=`, que trae por acción y en la moneda del evento (`eventCurrency`) el bruto (`taxSharesMarketExpenses`), la retención en origen (`taxSharesOriginWithholding`) y en destino (`taxSharesDestinationWithholding`). Si falla la descarga del detalle, el motivo queda en `detailError` y sale en la nota del dividendo.
5. **Compras y ventas**. `GET /broker/v2/stock-orders?stockAccountId=&dateFrom=&dateTo=&type=ALL` por tramos de cuatro meses; las `COMPLETE` se completan con `GET /broker/v2/stock-orders/{id}`: `executedShares`, `priceCurrency`, `grossAmountOperationCurrency`, `netAmountCurrency` (total cargado o abonado, en la moneda del valor), `instrumentIsin`, `executionDate`.

Todo lo descargado de una cuenta forma un `MiSnapshot`, que se puede guardar como JSON («Guardar la descarga») y volver a cargar.

## Qué trae la descarga

El JSON (`format: investsheet-myinvestor`, `version: 1`) guarda tal cual lo que devuelve la API, sin tocar nada:

- **`account`**: identificador, alias, IBAN y moneda de la cuenta de efectivo. Se usan la moneda y el identificador (para recordar la cuenta de la aplicación).
- **`from`**, **`to`**, **`fetchedAt`**: periodo pedido y momento de la descarga.
- **`flows`**: movimientos de la cuenta de efectivo, sin repetidos (`reference`). Campos que se usan:

  | Campo | Qué es | Para qué |
  |---|---|---|
  | `reference` | Identificador único del movimiento | Clave para no importarlo dos veces |
  | `operationDate`, `valueDate` | Fechas (ISO o milisegundos; se leen en hora de Madrid) | Fecha de la operación y cruces por fecha |
  | `operationClass`, `operationType` | Clase y tipo (`RENDIMIENTOS DE VALORES` / `ABONO DE DIVIDENDO`, `CV` / `COMPRA RV CONTADO`, `ME` / `TRANSFERENCIA INMEDIATA`, `LIQUIDACION INTERESES CUENTA` / `LIQUIDAC. INTERESES`, `MOVIMIENTOS DEPOSITOS` / `CARGO P/DEPOSITO` o `ABONO LIQUIDAC DEPO`) | Saber qué es |
  | `concept` | «NOMBRE @ acciones» en dividendos y compras, «ANUL. …» en anulaciones, «PERIODO …» en intereses, «APERTURA DEP.: nº» / «INTERESES DEP.: nº» en depósitos, el concepto de la transferencia | Nombre del valor, acciones, nº de depósito |
  | `amount` | Importe con signo, en la moneda de la cuenta | Efecto en la cuenta |
  | `operationRef` | Referencia de ancho fijo con el concepto en medio | Acciones (si no salen del concepto) y emparejar anulaciones |
  | `depositSettlementDetails` | Solo en vencimientos de depósito: capital (`amount`), intereses bruto y neto, % de retención | Partir capital e intereses |

  Llegan también `flowType` (IN/OUT), `totalBalance`, `fileRef` e `isMigrated`, que no se usan.
- **`events`**: eventos de la cuenta de valores (`toolDescription` con el nombre, `isin`, `ticker` con el mercado, `eventType`: `DE` es dividendo, fechas). **Solo vienen los recientes y los anunciados, unos dos meses.** A los `DE` del periodo se les añade `detail`: moneda (`eventCurrency`), bruto por acción (`taxSharesMarketExpenses`), retenciones en origen y en destino por acción (`taxSharesOriginWithholding`, `taxSharesDestinationWithholding`) y sus porcentajes (`originWithholdingPercent`, `destinationWithholdingPercent`). Si falla la descarga del detalle, el motivo queda en `detailError`.
- **`orders`**: órdenes de bolsa (`toolName`, `ticker`, `isin`, `status`, `operation`). A las ejecutadas (`COMPLETE`) se les añade `detail`: `executedShares`, `priceCurrency`, `grossAmountOperationCurrency` (bruto en la moneda del valor), `netAmountCurrency` (total cargado o abonado en esa moneda), `instrumentIsin`, `executionDate`. Trae también comisiones, cambio y neto en euros, que no se usan.

## Proceso

El motor (`src/lib/engine/myinvestor.ts`) es puro: lo que necesita de la base de datos se le pasa (buscar el valor, calendario y retención en origen del valor, cambios del BCE, cuentas, lo ya anotado). Cada movimiento de la cuenta acaba en **una sola propuesta**, salvo el vencimiento de un depósito, que da dos (capital e intereses). La clave (`external_ref`) es `myinvestor:mov:<reference>` (`…:intereses` para los intereses de un depósito) o, en las órdenes, `myinvestor:orden:<id>`.

1. Se descartan los movimientos sin referencia, sin fecha o con importe 0.
2. **Anulaciones**, emparejadas con lo que anulan.
3. **Órdenes ejecutadas**, cada una con el movimiento de la cuenta que la liquida.
4. **Abonos de dividendo**, **depósitos** e **intereses**.
5. **El resto** (transferencias, comisiones, lo desconocido).
6. **Valor de la aplicación**: por ISIN (`security.isin`); si no, por el nombre de MyInvestor recordado (`setting` `myinvestor.valor.<NOMBRE>`); si no, por ticker o `price_ticker` cuando solo hay un valor con él.
7. **Lo ya anotado**, frente a las operaciones de la cuenta de destino: misma referencia → «Ya importada»; tecleada a mano, del mismo tipo y valor, mismo efecto en la cuenta y a 4 días o menos → «Ya anotada»; mismo valor y tipo con otro importe → «¿Repetida?».
8. **Estado**: «Nueva»; «Revisar» si lleva avisos o algo calculado; «Falta elegir» si falta el tipo o el valor; «Anulada». Se marcan por defecto las nuevas y las de revisar.

## Cada tipo de movimiento

### Compras y ventas

Salen de la **orden**, no del movimiento: fecha de ejecución, acciones, precio, bruto y total cargado o abonado; ISIN y ticker para el valor. Se busca el movimiento que la liquida (mismo sentido, hasta 5 días): en euros, del mismo importe exacto; en divisa, el que menciona el ticker o el nombre, cuyo importe en euros es el total en cuenta, y el cambio es el efectivo (total en divisa entre euros), con aviso si se aleja más de un 1,5 % del BCE. Sin movimiento, en divisa se usa el BCE con aviso. Se guarda como **compra o venta** con acciones, precio, moneda, importe, total en cuenta y, en divisa, cambio; los gastos son la diferencia, como al teclearla. Las órdenes no ejecutadas o que no son compra ni venta (derechos, por ejemplo) no se proponen.

### Dividendos con evento

El nombre (lo anterior a la arroba del concepto) coincide con el `toolDescription` del evento y alguna fecha está a 5 días o menos. Acciones: las del concepto. Bruto y retenciones: lo del evento por acción × acciones. En euros, si el neto calculado no cuadra con el abonado, un céntimo a favor sale de la retención en destino y lo que falte va a gastos. En divisa (abonado en euros), el cambio se ajusta para que el neto cuadre al céntimo, con aviso si se aleja más de un 1,5 % del BCE. Se guarda como **dividendo** con acciones, dividendo por acción, moneda, bruto, retenciones, cambio y neto en cuenta.

### Dividendos sin evento

Los cobros de más de unos dos meses no tienen evento: el movimiento solo da nombre, acciones y neto en euros.

- **Valor**: el ISIN y el ticker salen de cualquier evento u orden descargados con el mismo nombre (el ticker sin el mercado: «PEP US» → `PEP`).
- **Moneda y dividendo por acción del calendario**: del calendario del valor en la aplicación (versión vigente en la fecha o, si empieza después, la primera; el mes del cobro o, si está a cero, el anterior o el siguiente).
- **Retenciones**: en origen, la de los eventos de MyInvestor de ese valor o, si no hay, la del valor en la aplicación; en destino, la de los eventos de MyInvestor (19 %) **sobre el bruto menos la de origen**, que es como la aplica MyInvestor. No se usa la retención en destino del valor en la aplicación: los de EE. UU. tienen el 4 % sobre el bruto, como en DEGIRO.
- **Otro cobro anotado**: si en otra cuenta de la aplicación hay un dividendo del mismo valor y moneda a 10 días o menos, su dividendo por acción (el anotado o, si no lo tiene, importe entre acciones). No cuentan los que se calcularon así (notas con «Desglose calculado»). Es lo más fiable: los cobros de otros brókeres traen el dividendo exacto, y el calendario es el de hoy, no el de entonces.
- **Cálculo**: vale el dividendo por acción de otro cobro anotado o, si no hay, el del calendario si queda a ±3 % del que sale del neto; además, en euros, la retención en destino resultante no debe apartarse más de 2 céntimos de la teórica y, en divisa, el cambio resultante debe quedar a menos de un 1,5 % del BCE. Si no, se usa el que sale del neto con el cambio del BCE, a cuatro decimales. El neto siempre queda exacto: en euros se ajusta la retención en destino; en divisa, el cambio. El bruto se redondea al céntimo sin el error de la coma flotante (3 × 0,345 = 1,04). Cálculo en `dividendBreakdown`, que usan el servidor y la pantalla.
- **Dividendo por acción editable**: en la pantalla, estos cobros llevan un campo con el dividendo por acción propuesto. Al cambiarlo se recalcula allí mismo el desglose (bruto, retenciones y cambio), con aviso si el cambio se aleja del BCE; «Recalcular» lo guarda en la sesión de importación e «Importar» lo usa. La operación lleva en las notas «Dividendo por acción indicado al importar; retenciones calculadas».
- Queda en **«Revisar»**, marcado, con una nota de cómo se ha calculado (y lo que decían el otro cobro o el calendario si no se usaron). En las notas de la operación se añade «Desglose calculado a partir de otro cobro anotado del mismo dividendo», «… a partir del calendario de dividendos» o «… a partir del neto abonado y las retenciones de MyInvestor».
- Sin valor o sin calendario ni cambio, queda «Falta elegir» con el neto. Al elegir el valor y pulsar «Recalcular con los valores elegidos», o al importar, se recuerda el valor y se calcula.

### Anulaciones

«ANUL. NOMBRE @ acciones» con importe negativo. Se empareja con el abono que anula: mismo nombre e importe, hasta 15 días antes y, si se puede, la misma parte inicial de `operationRef`. Los dos quedan en una propuesta **«Anulada»** que no se puede marcar. El abono que MyInvestor hace después de la anulación es un cobro normal.

### Intereses de la cuenta

Liquidación mensual (`LIQUIDAC. INTERESES`, concepto «PERIODO …»). Si hay un cargo de retención aparte del mismo día (`RETE.LIQUIDA`), lo abonado es el bruto y ese cargo la retención. Si no (lo normal en MyInvestor), lo abonado es neto: el bruto es el que, menos su retención del 19 % redondeada al céntimo, da el neto exacto. Se guarda como **intereses** con bruto y retención, en «Revisar», y en las notas «Retención calculada (19 %)».

### Depósitos

Se anotan como **traspasos** entre la cuenta importada y la **cuenta de depósitos** de la misma cartera y moneda (la única con «DEP» en el código o «depósito» en el nombre):

- **Apertura** (`CARGO P/DEPOSITO`): traspaso de la cuenta a la de depósitos.
- **Vencimiento** (`ABONO LIQUIDAC DEPO`): el abono es el capital más los intereses netos. El capital sale de `depositSettlementDetails` o, si no viene, de la apertura del mismo depósito (mismo número al final del concepto) si está en la descarga. Se parte en un traspaso de vuelta del capital y unos **intereses** con el bruto de la liquidación (o, si no viene, calculado con el 19 %, en «Revisar»).
- Sin cuenta de depósitos, o sin saber el capital, quedan en «Falta elegir» con una nota.

### Transferencias, comisiones y lo demás

| Movimiento | Propuesta |
|---|---|
| Entrada con «TRANSF», «TRASPASO», «INGRESO» o «BIZUM» | **Aportación** por el importe |
| Salida con «TRANSF», «TRASPASO» o «REINTEGRO» | **Retirada**, en «Revisar» |
| Salida con «COMISI» o «CUSTODIA» | **Gasto** |
| Cualquier otra cosa | «Falta elegir»: se elige el tipo en la pantalla |

## Alta en la aplicación

Al pulsar «Importar las marcadas», el servidor recuerda los valores elegidos para cada nombre, **vuelve a calcular las propuestas** a partir de lo descargado (no se fía de lo que manda el navegador) y da de alta las marcadas por fecha, con las entradas de dinero primero dentro de cada día. Cada una pasa por el mismo código que el formulario de alta (`saveOperation`): mismos campos, guardados en `input_json`, y mismas validaciones; los avisos (saldo negativo, por ejemplo) se aceptan y los errores se listan sin guardar esa operación. Además:

- `source = 'myinvestor'` y `external_ref` con la clave, única: no se puede importar dos veces.
- Notas: «MyInvestor: <concepto>», más lo calculado si lo hay.
- Cuenta: la elegida al descargar; en el traspaso de vuelta de un depósito, la de depósitos como origen.
- Queda recordado: el ISIN en el valor (si no tenía), el nombre de MyInvestor con su valor y la cuenta de la aplicación con la de MyInvestor.

## Credenciales y captcha

- La contraseña no se guarda: vive en la memoria del servidor hasta que se completa el acceso (como mucho 30 minutos). La sesión de importación va ligada a una *cookie* de la ruta, que dura 7 días y se renueva con cada uso. El acceso a MyInvestor (su token y la firma pendiente) vive solo en memoria y caduca a los 30 minutos sin uso o al pararse la máquina; solo hace falta para descargar. Lo descargado, la cuenta de destino y los dividendos por acción tecleados se guardan en la base (`import_review`, migración 15) hasta «Volver», «Salir» o 7 días sin usarlos, para que una revisión larga no se pierda: Fly.io para la máquina a los pocos minutos sin peticiones, y un despliegue la reinicia. Hasta la 1.0.1 todo estaba en memoria e «Importar» fallaba tras una revisión de unos minutos.
- MyInvestor puede pedir un captcha (`SECURITY_001`) al entrar desde un servidor. El 2026-12-11 lo pidió tras dos entradas el mismo día, cada una con un identificador de dispositivo nuevo; desde la 1.0.2 se repite siempre el mismo, como hace su aplicación, para que el dispositivo quede como conocido tras el primer SMS. Suele levantarse solo al cabo de unas horas; insistir lo empeora. Si no, se descarga desde casa con `npm run myinvestor -- fichero.json 2026-01-01` y el fichero se sube en la misma pantalla. El fichero contiene datos reales: no se versiona.
- **Primera prueba real** (2026-12-03 y 04): el acceso y la descarga funcionan. Los dividendos llegaban sin retenciones porque el concepto lleva los títulos («NOMBRE @ 3») y no se cruzaba con el evento, y porque los eventos solo cubren los últimos meses; resuelto con lo descrito arriba. Si algo no se entiende, guardar la descarga (JSON) para revisarla.
- **Decisiones del propietario** (2026-12-04): los intereses de la cuenta se anotan con la retención calculada; los depósitos, como traspasos a una cuenta de depósitos de cada cartera; los dividendos con desglose calculado se marcan por defecto y lo dicen en sus notas.
