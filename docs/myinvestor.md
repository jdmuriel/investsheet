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
| Cliente y alta | `src/lib/server/myinvestor.ts` | Llamadas a la API, sesiones de importación en memoria, propuestas con los datos de la base y alta de las elegidas |
| Pantalla | `src/routes/ajustes/myinvestor/` | Ajustes → «Importar desde MyInvestor»: entrar, elegir cuenta y fechas, revisar y guardar. `datos/` descarga lo bajado como JSON |
| Script | `scripts/myinvestor.ts` (`npm run myinvestor -- salida.json [desde] [hasta]`) | La misma descarga desde el ordenador de casa, a un JSON que se sube en la pantalla |

Esquema (migración 12): `operation.external_ref` (referencia del movimiento de origen, única) y `security.isin` (única). Las operaciones importadas llevan `source = 'myinvestor'`, sus campos en `input_json` como las tecleadas, y en las notas el concepto de MyInvestor.

## Flujo

1. **Acceso**. `POST /login/api/v2/auth/token` con `customerId` (DNI o NIE) y `password`. Respuestas:
   - 200: `payload.data.accessToken`, que va como `Authorization: Bearer` en lo demás.
   - 202 con `otpId` y `signatureRequestId`: MyInvestor ha mandado un SMS; se repite la llamada añadiendo `otpId`, `signatureRequestId` y `code`.
   - 202 con `pendingSignatureMethods` que incluye `OTP_SMS`: se pide el SMS con `POST /signature/api/v3/public/signature/{id}?method=OTP_SMS` (devuelve `signatureId`), se valida con `POST …/{id}/validate/{signatureId}` y `{code}` y se vuelve a pedir el token.
   - 400: credenciales o código incorrectos. 403 con `status.code = SECURITY_001`: pide captcha (ver más abajo).
   - Cabeceras: `x-device-id` (un UUID por sesión), `x-myinvestor-app: version=…,platform=web`, `Origin` y `Referer` con la dirección de la API.
2. **Cuentas**. `GET /cperf-server/api/v2/cash-accounts/self` (activas y de tipo `CASH_ACCOUNT`) y `GET /cperf-server/api/v2/securities-accounts/self-basic`, que se unen por `cashAccountId`. La cuenta de la aplicación elegida para cada una se recuerda en `setting` (`myinvestor.cuenta.<id>`).
3. **Movimientos de la cuenta**. `GET /cperf-server/api/v2/cash-accounts/{accountId}/flows?dateFrom=AAAAMMDD&dateTo=AAAAMMDD` (o `/account/api/v3/account/{accountUuid}/flows` con `AAAA-MM-DD` si la cuenta tiene `accountUuid`), por tramos de dos meses. Si el periodo es antiguo responde con `signatureRequestId`: hay que aprobarlo en la aplicación del móvil (`POST /signature/api/v3/signature/{id}?method=INAPP`, se consulta con `GET /signature/api/v3/signature?signatureRequestId=`) y repetir la petición del periodo entero con la cabecera `x-signature-id`.
4. **Dividendos**. `GET /broker/v2/financial-events?accountId={valores}`. Se guardan todos los eventos, para poder ver en la descarga qué devuelve MyInvestor; las fechas pueden venir como texto o en milisegundos. Los de tipo `DE` del periodo se completan con `GET /broker/v2/financial-events/{eventId}?accountId=`, que trae por acción y en la moneda del evento (`eventCurrency`) el bruto (`taxSharesMarketExpenses`), la retención en origen (`taxSharesOriginWithholding`) y en destino (`taxSharesDestinationWithholding`). Si falla la descarga del detalle, el motivo queda en `detailError` y sale en la nota del dividendo.
5. **Compras y ventas**. `GET /broker/v2/stock-orders?stockAccountId=&dateFrom=&dateTo=&type=ALL` por tramos de cuatro meses; las `COMPLETE` se completan con `GET /broker/v2/stock-orders/{id}`: `executedShares`, `priceCurrency`, `grossAmountOperationCurrency`, `netAmountCurrency` (total cargado o abonado, en la moneda del valor), `instrumentIsin`, `executionDate`.

Todo lo descargado de una cuenta forma un `MiSnapshot`, que se puede guardar como JSON y volver a cargar.

## Cruce y propuestas

Cada movimiento de la cuenta acaba en una sola propuesta; la clave (`external_ref`) es `myinvestor:mov:<reference>` o, en las órdenes, `myinvestor:orden:<id>`.

- **Órdenes ejecutadas** → compra o venta, con el importe bruto y como total en cuenta el neto (los gastos salen de la diferencia, como al teclearlas). Se busca el cargo o abono de la cuenta: mismo sentido, hasta 5 días después y, en euros, el mismo importe. En divisa, el que menciona el ticker o el nombre; su importe en euros es el total en cuenta y el cambio es el efectivo (neto en divisa entre euros). Sin cargo encontrado, en divisa se usa el cambio del BCE y se avisa.
- **Abonos de dividendo** (clase `RENDIMIENTOS DE VALORES`, tipo `ABONO DE DIVIDENDO`) → dividendo. El concepto es «NOMBRE @ títulos»; `operationRef` es una referencia de ancho fijo con ese mismo texto en medio. Se cruzan con el evento del mismo nombre (lo anterior a la arroba frente a `toolDescription`) con alguna fecha a 5 días o menos. Bruto y retenciones = importe por acción × títulos. En euros, si el neto calculado no cuadra con el abonado, un céntimo a favor sale de la retención en destino y lo que falte va a gastos. **En divisa** el neto llega en euros: el cambio se ajusta para que el neto cuadre al céntimo y se avisa si se aleja más de un 1,5 % del BCE (sería señal de que alguna retención viene en euros y no en la divisa). Sin evento, o con varios, se propone el neto para completarlo a mano, salvo que se pueda estimar (abajo).
- **Dividendos sin evento** (visto con datos reales el 2026-12-04): `financial-events` solo devuelve los eventos recientes y los anunciados (unos dos meses), así que los cobros anteriores llegan sin desglose. Entonces:
  - El valor sale de cualquier evento u orden descargados con el mismo nombre, que traen ISIN y ticker (el ticker de los eventos lleva el mercado, «PEP US», y se quita).
  - El desglose se estima. La retención en origen es la de los eventos de MyInvestor de ese valor o, si no hay, la del valor en la aplicación. La de destino es la que aplican los eventos de MyInvestor (19 %) **sobre el bruto menos la de origen**. No se usa la retención en destino del valor en la aplicación: allí los de EE. UU. tienen el 4 % sobre el bruto, como en DEGIRO. El dividendo por acción es el del calendario (versión vigente o, si empieza después, la primera; ese mes o uno al lado) si cuadra con el neto (±3 % y, en divisa, cambio a menos de un 1,5 % del BCE); si no, el que sale del neto con el cambio del BCE, a cuatro decimales. El neto queda exacto: en euros se ajusta la retención en destino; en divisa, el cambio. La propuesta queda «revisar», con una nota que dice cómo se ha calculado.
- **Anulaciones** («ANUL. NOMBRE @ títulos», importe negativo): se emparejan con el abono que anulan (mismo nombre e importe, hasta 15 días antes, y si puede ser la misma parte inicial de la referencia) y los dos quedan en una propuesta «anulada» que no se importa.
- **Depósitos** (clase `MOVIMIENTOS DEPOSITOS`): la apertura es un cargo y el vencimiento un abono con el capital y los intereses netos. Si el vencimiento trae `depositSettlementDetails` (capital, intereses bruto y neto), se parte en intereses (bruto y retención) y capital devuelto; el resto de movimientos de depósitos hay que decidir cómo anotarlos.
- **Intereses** (clase `LIQUIDACION INTERESES CUENTA`, tipo `INTERESES S/F` o concepto con «interés») → intereses, con la retención del cargo `RETE.LIQUIDA` del mismo día. Las liquidaciones mensuales de la cuenta (`LIQUIDAC. INTERESES`) llegan sin retención aparte.
- **Resto**: transferencias recibidas → aportación; comisiones → gasto; transferencias emitidas → retirada (para revisar); movimientos de depósitos y lo no reconocido → hay que elegir el tipo.
- **Valor**: por ISIN (`security.isin`); si no, por el nombre de MyInvestor recordado (`setting` `myinvestor.valor.<NOMBRE>`); si no, por ticker o `price_ticker` cuando solo hay uno. Las órdenes y los eventos de dividendo traen el ISIN, pero el abono del dividendo en la cuenta solo trae el nombre: el ISIN le llega si se cruza con su evento. Al importar, el ISIN queda en el valor elegido y el nombre queda recordado. En pantalla el valor se puede cambiar siempre (lo elegido manda y pasa a ser lo recordado), y al elegirlo en una fila se rellenan las demás del mismo nombre. «Recalcular con los valores elegidos» los recuerda y vuelve a calcular, para ver el desglose antes de importar; al importar se hace lo mismo antes de guardar.
- **Lo ya anotado**: lo que tiene la misma referencia está «ya importado»; una operación sin referencia del mismo tipo, cuenta, valor e importe a 4 días o menos se da por «ya anotada» a mano; si es del mismo valor y tipo pero otro importe, queda «¿repetida?» sin marcar.

Se marcan por defecto las nuevas y las de revisar. Al guardar, el servidor vuelve a calcular las propuestas a partir de lo descargado (no se fía de lo que manda el navegador) y da de alta las marcadas en orden de fecha, con las entradas de dinero primero dentro de cada día, aceptando los avisos de saldo.

## Credenciales y captcha

- La contraseña no se guarda: vive en la memoria del servidor hasta que se completa el acceso (como mucho 30 minutos). La sesión de importación (token de MyInvestor y lo descargado) también está solo en memoria, ligada a una *cookie* de la ruta, y se pierde si la máquina se para.
- MyInvestor puede pedir un captcha (`SECURITY_001`) al entrar desde un servidor. Entonces se descarga desde casa con `npm run myinvestor -- fichero.json 2026-01-01` y el fichero se sube en la misma pantalla. El fichero contiene datos reales: no se versiona.
- **Primera prueba real** (2026-12-03 y 04): el acceso y la descarga funcionan. Los dividendos llegaban sin retenciones porque el concepto lleva los títulos («NOMBRE @ 3») y no se cruzaba con el evento, y porque los eventos solo cubren los últimos meses; resuelto con lo descrito arriba. Si algo no se entiende, guardar la descarga (JSON) para revisarla.
