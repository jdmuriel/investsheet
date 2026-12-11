# API para asistentes

La aplicación expone una API JSON en `/api/v1` para que un asistente (o un script) pueda consultar datos y anotar, cambiar o borrar operaciones. Escribe por la misma vía que el formulario: mismas validaciones, mismo registro de auditoría, y la operación queda marcada con origen `api`.

## Acceso

- Cabecera `Authorization: Bearer <token>`. El token es el secreto `API_TOKEN` de Fly; debe tener al menos 32 caracteres. Sin ese secreto la API responde 503.
- La API no acepta la sesión del navegador, y el token no da acceso a las pantallas.
- Las peticiones de escritura (`POST`, `PUT` y también `DELETE`) deben llevar `Content-Type: application/json`; sin ella el servidor responde 403.
- El token da acceso completo de lectura y escritura a todas las carteras. Para revocarlo basta cambiar el secreto.

Para activarla o cambiar el token:

```bash
fly secrets set API_TOKEN="$(openssl rand -hex 32)" --app investsheet
```

## Rutas

| Ruta | Qué hace |
|---|---|
| `GET /api/v1` | Guía: carteras con sus cuentas, tipos de operación con sus campos y normas de escritura. **Un asistente debe empezar por aquí.** |
| `GET /api/v1/valores` | Valores conocidos, con moneda, porcentajes de retención, ticker de precios, si están activos y cuántas operaciones y efectos los usan (`uses`). `dividendSchedule` es el calendario de dividendos vigente, el del cuadro de cartera (`validFrom`, `currency`, `months` con el importe por acción de enero a diciembre y `annual`, su suma), o `null`; `dividendEstimate`, el dividendo anual estimado: en los valores con calendario es la suma de su calendario vigente, en la moneda del valor, y se recalcula al cambiar el calendario; en los demás, el que se teclee. Ninguno de los dos incluye dividendos extraordinarios: sirven para calcular el PADI esperado en un año normal. |
| `PATCH /api/v1/valores/{ticker}` | Cambia solo los datos enviados: `name`, `priceTicker`, `country`, `currency`, `sector`, `supersector`, `zone`, `tier` (texto o `null`), `active` y `reinvest` (`true` o `false`), `whtSourcePct` y `whtDestPct` (porcentaje como número, 15 = 15 %, o `null`), `targetPrice` y `dividendEstimate` (número en la moneda del valor, o `null`). `zone` es «España», «EE. UU.» o «Resto del mundo»; `tier`, «T1», «T2», «T3» o `null`. |
| `GET /api/v1/cambios-dividendo?valor=` | Cambios de dividendo anotados: dividendo anual anterior y nuevo, moneda, cambio, enlace y nota. |
| `POST /api/v1/cambios-dividendo` | Anota un cambio de dividendo anunciado, como la ficha del dividendo con «cambio de dividendo» marcado: `security` (ticker), `date` (la del anuncio) y el calendario nuevo, como `perPayment` (el nuevo dividendo por pago, en los meses en que pagaba el calendario anterior) o `months` (12 importes por acción, de enero a diciembre). Opcionales: `fxRate` (sin él, el del BCE en esa fecha), `url` y `note`. Crea la versión del calendario en esa fecha, anota el dividendo anual anterior y el nuevo, y responde con el calendario (`schedule`), el cambio (`change`, con `changePct`) y las versiones posteriores que quitó por repetir el calendario anterior (`removedVersions`). Con `"dryRun": true` responde lo mismo sin guardar. Un valor sin calendario necesita antes uno (con el `PUT` de abajo, con una fecha anterior): si no, el cambio saldría «de 0 a…». |
| `PUT /api/v1/valores/{ticker}/calendario` | Guarda el calendario de dividendos del valor desde `date` sin anotar cambio de dividendo: la primera versión de un valor, o una corrección del reparto por meses (sustituye la versión de esa fecha si la hay). `months` o `perPayment` como en el `POST` anterior y, si se quiere, `currency` (por defecto, la del valor). Admite `"dryRun": true`. |
| `PATCH /api/v1/cambios-dividendo/{id}` | Corrige la moneda (`currency`), la fecha (`date`, `AAAA-MM-DD`) o las dos de un cambio de dividendo y, si se quiere, su cambio (`fxRate`); sin `fxRate` se toma el del BCE en la fecha del cambio (la nueva, si cambia), y en euros es 1. Si el cambio creó una versión del calendario en su fecha, la versión se mueve con él; un cambio importado de la hoja no tiene versión propia y solo cambia de fecha. |
| `DELETE /api/v1/valores/{ticker}?confirm=1` | Borra un valor que no usa ninguna operación, con sus precios y dividendos previstos. Un valor con historia no se borra: se marca inactivo. |
| `GET /api/v1/carteras/{cartera}/estado?fecha=AAAA-MM-DD` | Saldos por cuenta, capital, resultado del año, posiciones (acciones, coste, coste reducido, precio medio) y métricas anuales, a una fecha o al final del registro. |
| `GET /api/v1/carteras/{cartera}/operaciones` | Operaciones filtradas por `desde`, `hasta`, `tipo`, `valor`, `cuenta` y `texto`; `limite` (50 por defecto, 500 como máximo) devuelve las más recientes. |
| `POST /api/v1/carteras/{cartera}/cuentas` | Da de alta una cuenta: `code` (hasta 12 letras, cifras o guiones), `name`, `currency` (`EUR`, `USD`, `GBP`) y, si se quiere, `broker`. |
| `POST /api/v1/carteras/{cartera}/operaciones` | Alta de una operación. |
| `GET /api/v1/operaciones/{id}` | Una operación, con los campos tecleados (`fields`) y sus efectos. |
| `PUT /api/v1/operaciones/{id}` | Sustituye una operación; se envían todos sus campos (los de `fields`, cambiando lo que haga falta). |
| `DELETE /api/v1/operaciones/{id}?confirm=1` | Borra una operación. |

`{cartera}` es el identificador o el nombre. Los importes van en unidades de su moneda y las acciones en unidades.

## Escritura

El cuerpo es un objeto JSON con `type`, `date` y los campos de ese tipo, los mismos que pide el formulario (la guía los lista). Las cuentas se indican por su código y los valores por su ticker.

```json
{ "type": "DIVIDENDOS", "date": "2025-06-01", "account": "BANCO", "security": "ACME", "quantity": 100, "price": 0.5, "whtDest": 9.5 }
```

Además de los campos admite:

- `"dryRun": true` — valida y devuelve descripción, movimientos de efectivo, saldo resultante e importes en euros **sin guardar nada**. Sirve para enseñar la operación antes de anotarla.
- `"confirm": true` — acepta los avisos (por ejemplo, una cuenta que queda en negativo).
- `"createSecurity": true` — da de alta el ticker si no existe.
- `"keepEffects": true` — en operaciones importadas de la hoja antigua, cambia solo fecha, descripción, notas, el valor (`security`) al que se atribuye la operación y la etiqueta de su moneda (`currency`), sin recalcular importes. Sirve para corregir un ticker o una moneda mal anotados. Si la operación mueve acciones, el valor debe ser el de esas acciones.

Respuestas: `201` o `200` con `saved`, `id`, descripción y saldos resultantes; `422` con `errors` si la operación no es válida (no se guarda nada); `409` con `warnings` si necesita `confirm`; `401` sin token válido; `404` si no existe.

## Uso desde una sesión de Claude Code

El token se guarda como secreto de red del entorno para el host de la aplicación; el asistente no llega a verlo. Flujo recomendado al pedir «anota esta operación»: leer la guía, enviar la operación con `dryRun`, enseñar el resultado y, con el visto bueno, repetirla sin `dryRun`.

## Servidor MCP

La misma lógica se sirve como servidor MCP en `/mcp`, con OAuth, para usarla como conector desde Claude y desde Claude Code: ver [mcp.md](mcp.md). `/mcp` acepta también este token.
