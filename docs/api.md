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
| `GET /api/v1/securities` | Valores conocidos, con moneda, porcentajes de retención, ticker de precios, si están activos y cuántas operaciones y efectos los usan (`uses`). `dividendSchedule` es el calendario de dividendos vigente, el del cuadro de cartera (`validFrom`, `currency`, `months` con el importe por acción de enero a diciembre y `annual`, su suma), o `null`; `dividendEstimate`, el dividendo anual estimado: en los valores con calendario es la suma de su calendario más reciente, en la moneda del valor, y se recalcula con cada cambio del calendario (también al anotar un cambio de dividendo); en los demás, el que se teclee. Ninguno de los dos incluye dividendos extraordinarios: sirven para calcular el PADI esperado en un año normal. |
| `PATCH /api/v1/securities/{ticker}` | Cambia solo los datos enviados: `name`, `priceTicker`, `country`, `currency`, `sector`, `supersector`, `zone`, `tier` (texto o `null`), `active` y `reinvest` (`true` o `false`), `whtSourcePct` y `whtDestPct` (porcentaje como número, 15 = 15 %, o `null`), `targetPrice` y `dividendEstimate` (número en la moneda del valor, o `null`). `zone` es «España», «EE. UU.» o «Resto del mundo»; `tier`, «T1», «T2», «T3» o `null`. |
| `DELETE /api/v1/securities/{ticker}?confirm=1` | Borra un valor que no usa ninguna operación, con sus precios y dividendos previstos. Un valor con historia no se borra: se marca inactivo. |
| `PUT /api/v1/securities/{ticker}/dividend-schedule` | Guarda el calendario de dividendos del valor desde `date` **sin anotar cambio de dividendo**: la primera versión de un valor, o una corrección del reparto por meses (sustituye la versión de esa fecha si la hay). `months` (12 importes por acción, de enero a diciembre, 0 en los meses sin pago) y, si se quiere, `currency` (por defecto, la del valor). Admite `"dryRun": true`. Responde como el `POST` de cambios, con `change: null`. |
| `GET /api/v1/dividend-changes?security=` | Cambios de dividendo anotados: dividendo anual anterior y nuevo, moneda, cambio, enlace y nota. |
| `POST /api/v1/dividend-changes` | Anota un cambio de dividendo anunciado, como la ficha del dividendo con «cambio de dividendo» marcado: `security` (ticker), `date` (la del anuncio) y `months`, el calendario nuevo completo. Opcionales: `fxRate` (sin él, el del BCE en esa fecha), `url` y `note`. Ver «Cambios de dividendo y calendario» más abajo. |
| `DELETE /api/v1/dividend-changes/{id}?confirm=1` | Borra un cambio de dividendo, como la papelera de la solapa «Cambios»: quita también la versión del calendario que creó y repone las que quitó. Responde con el cambio borrado y el calendario que queda vigente (`schedule`). Sin `confirm=1`, 409. Para corregir un cambio mal anotado: borrarlo y anotarlo de nuevo. |
| `PATCH /api/v1/dividend-changes/{id}` | Corrige la moneda (`currency`), la fecha (`date`, `AAAA-MM-DD`) o las dos de un cambio de dividendo y, si se quiere, su cambio (`fxRate`); sin `fxRate` se toma el del BCE en la fecha del cambio (la nueva, si cambia), y en euros es 1. Si el cambio creó una versión del calendario en su fecha, la versión se mueve con él; un cambio importado de la hoja no tiene versión propia y solo cambia de fecha. |
| `GET /api/v1/portfolios/{portfolio}/state?date=AAAA-MM-DD` | Saldos por cuenta, capital, resultado del año, posiciones (acciones, coste, coste reducido, precio medio) y métricas anuales, a una fecha o al final del registro. |
| `GET /api/v1/portfolios/{portfolio}/operations` | Operaciones filtradas por `from`, `to`, `type`, `security`, `account` y `text`; `limit` (50 por defecto, 500 como máximo) devuelve las más recientes. |
| `POST /api/v1/portfolios/{portfolio}/accounts` | Da de alta una cuenta: `code` (hasta 12 letras, cifras o guiones), `name`, `currency` (`EUR`, `USD`, `GBP`) y, si se quiere, `broker`. |
| `POST /api/v1/portfolios/{portfolio}/operations` | Alta de una operación. |
| `GET /api/v1/operations/{id}` | Una operación, con los campos tecleados (`fields`) y sus efectos. |
| `PUT /api/v1/operations/{id}` | Sustituye una operación; se envían todos sus campos (los de `fields`, cambiando lo que haga falta). |
| `DELETE /api/v1/operations/{id}?confirm=1` | Borra una operación. |

Las rutas y los parámetros van en inglés desde la 2.0.0 (antes, `/valores`, `/carteras/{cartera}/operaciones?desde=…`, etc.); una ruta desconocida responde 404 en JSON remitiendo a la guía. Los códigos de tipo de operación (`DIVIDENDOS`, `COMPRA`…) y los mensajes siguen en español.

`{portfolio}` es el identificador o el nombre de la cartera. Los importes van en unidades de su moneda y las acciones en unidades.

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

## Cambios de dividendo y calendario

- El **calendario de dividendos** es de cada valor y tiene versiones con fecha (`validFrom`): 12 importes por acción, de enero a diciembre, en una moneda. En una fecha manda la última versión con `validFrom` anterior o igual. Lo usan el cuadro de cartera, el PADI previsto, «Próximos dividendos» y `dividendEstimate`.
- Un **cambio de dividendo** es una entrada del histórico (fecha, dividendo anual anterior y nuevo, moneda, cambio, enlace y nota): la solapa «Cambios» de `/dividendos`, con su efecto por cartera.
- `POST /dividend-changes` hace las dos cosas a la vez: crea la versión del calendario en `date` con `months` y anota el cambio. El anual anterior **no se envía**: es la suma del calendario vigente antes de esa fecha; el nuevo, la de `months`. Quita además las versiones posteriores que solo repetían el calendario anterior, y borrar el cambio (`DELETE /dividend-changes/{id}` o desde la pantalla) deshace todo eso.
- `months` va siempre completo. Para una subida trimestral, se parte del `dividendSchedule` de `GET /securities` y se cambian los meses de pago; un valor con dos pagos distintos lleva cada uno en su mes, por ejemplo `[0.32,0,0,0,0,0,0.52,0,0,0,0,0]` para un dividendo a cuenta en enero y un complementario en julio.
- Un valor sin calendario necesita antes uno (`PUT /securities/{ticker}/dividend-schedule` con una fecha anterior): si no, el cambio sale «de 0 a…».
- Se rechaza un cambio que no cambia el dividendo anual (eso es una corrección del calendario) o que cambia de moneda.
- Respuesta: el calendario guardado (`schedule`, con `annual`), el cambio (`change`, con `id` y `changePct`) y las versiones quitadas (`removedVersions`). Con `"dryRun": true`, lo mismo sin guardar (`saved: false`, `change.id: null`).

## Uso desde una sesión de Claude Code

El token se guarda como secreto de red del entorno para el host de la aplicación; el asistente no llega a verlo. Flujo recomendado al pedir «anota esta operación»: leer la guía, enviar la operación con `dryRun`, enseñar el resultado y, con el visto bueno, repetirla sin `dryRun`.

## Servidor MCP

La misma lógica se sirve como servidor MCP en `/mcp`, con OAuth, para usarla como conector desde Claude y desde Claude Code: ver [mcp.md](mcp.md). `/mcp` acepta también este token.
