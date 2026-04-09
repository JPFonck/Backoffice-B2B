# Backoffice B2B — Backend Monorepo

Backend para un sistema de gestión de pedidos B2B compuesto por dos APIs REST,
una base de datos MySQL compartida y un Lambda orquestador.

---

## Arquitectura

```
                    ┌─────────────────────────────┐
  Cliente externo   │   Lambda Orquestador        │  puerto 3000
  ─────────────────►│   (serverless-offline)      │
                    └────────────┬────────────┬───┘
                                 │            │
                    ┌────────────▼──┐   ┌─────▼──────────────┐
                    │ Customers API │   │    Orders API      │  
                    │  puerto 3001  │◄──│     puerto 3002    │
                    └──────┬────────┘   └──────┬─────────────┘
                           │                   │
                    ┌──────▼───────────────────▼──────┐
                    │           MySQL 8.0             │
                    │  host: 3307 (externo al host)   │
                    │  host: 3306 (interno Docker)    │
                    └─────────────────────────────────┘
```

- **Customers API** gestiona clientes con soft-delete y paginación por cursor.
- **Orders API** gestiona productos y órdenes, con transacciones MySQL e idempotencia.
- **Lambda Orquestador** encapsula el flujo crear + confirmar orden en una sola llamada.
- Las APIs comparten la misma instancia MySQL (base de datos `backoffice`).
- La comunicación interna entre servicios usa `SERVICE_TOKEN` (endpoint `/internal`).

---

## Prerequisitos

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) (con Docker Compose)
- Node.js 22 y npm (solo para el Lambda y desarrollo local)

---

## Quick Start

### 1. Copiar los archivos de entorno

```bash
cp customers-api/.env.example customers-api/.env
cp orders-api/.env.example     orders-api/.env
cp lambda-orchestrator/.env.example lambda-orchestrator/.env
```

### 2. Levantar la infraestructura con Docker Compose

```bash
docker compose up --build
```

MySQL tarda ~30 s en estar disponible la primera vez. Espera a ver en los logs:

```
customers-api running on port 3001
orders-api running on port 3002
```

### 3. Verificar que los servicios responden

```bash
curl http://localhost:3001/health
curl http://localhost:3002/health
```

Ambos deben devolver `{"status":"ok"}`.

---

## Servicios y puertos

| Servicio | Puerto (host) | Descripción |
|---|---|---|
| Customers API | 3001 | Gestión de clientes |
| Orders API | 3002 | Gestión de productos y órdenes |
| Lambda Orquestador | 3000 | Crear + confirmar orden en un paso |
| MySQL | 3307 | Base de datos (expuesta al host) |

---

## Generar un JWT de prueba

Todos los endpoints públicos requieren `Authorization: Bearer <token>`.
Para obtener un token de prueba, ejecuta desde `customers-api/` o `orders-api/`:

```bash
cd customers-api && npm install
node -e "const jwt = require('jsonwebtoken'); console.log(jwt.sign({ sub: 'test' }, 'supersecret_change_in_production', { expiresIn: '8h' }));"
```

Copia el token impreso y úsalo en el header `Authorization: Bearer <token>`.

---

## Ejecutar el Lambda localmente

El Lambda corre fuera de Docker con `serverless-offline`. Requiere que Docker
esté corriendo (para que Customers API y Orders API estén disponibles).

```bash
cd lambda-orchestrator
npm install
npm run dev
```

El Lambda queda disponible en `http://localhost:3000`.

---

## Datos del seed

La base de datos se inicializa automáticamente con los siguientes datos:

### Clientes

| id | Nombre | Email |
|---|---|---|
| 1 | ACME Corp | ops@acme.com |
| 2 | TechStart SAS | contact@techstart.io |
| 3 | Global Imports LLC | orders@globalimports.com |

### Productos

| id | SKU | Nombre | Precio | Stock |
|---|---|---|---|---|
| 1 | LAPTOP-001 | Laptop Pro 15 | 1299.00 | 10 |
| 2 | MOUSE-001 | Wireless Mouse | 29.99 | 50 |
| 3 | MONITOR-001 | 4K Monitor 27in | 459.99 | 5 |
| 4 | HEADSET-001 | Noise Cancelling Headset | 199.99 | 0 |

### Órdenes

| id | customer_id | status | total |
|---|---|---|---|
| 1 | 1 (ACME Corp) | CREATED | 1299.00 |

---

## Variables de entorno

### customers-api

| Variable | Valor por defecto | Descripción |
|---|---|---|
| `PORT` | 3001 | Puerto de la API |
| `DB_HOST` | mysql | Host MySQL (nombre del servicio Docker) |
| `DB_PORT` | 3306 | Puerto MySQL interno |
| `DB_NAME` | backoffice | Nombre de la base de datos |
| `DB_USER` | app | Usuario MySQL |
| `DB_PASSWORD` | secret | Contraseña MySQL |
| `JWT_SECRET` | supersecret_change_in_production | Secret para verificar JWTs |
| `SERVICE_TOKEN` | internal-service-token-change-in-production | Token para el endpoint `/internal` |

### orders-api

Mismas variables que `customers-api`, más:

| Variable | Valor por defecto | Descripción |
|---|---|---|
| `PORT` | 3002 | Puerto de la API |
| `CUSTOMERS_API_BASE` | http://customers-api:3001 | URL base de Customers API (Docker) |

### lambda-orchestrator

| Variable | Valor por defecto | Descripción |
|---|---|---|
| `CUSTOMERS_API_BASE` | http://localhost:3001 | URL de Customers API (localhost) |
| `ORDERS_API_BASE` | http://localhost:3002 | URL de Orders API (localhost) |
| `SERVICE_TOKEN` | internal-service-token-change-in-production | Token para llamadas internas |
| `JWT_SECRET` | supersecret_change_in_production | Secret para generar JWTs hacia Orders API |

---

## Referencia de API

Los specs completos están en:
- [`customers-api/openapi.yaml`](customers-api/openapi.yaml)
- [`orders-api/openapi.yaml`](orders-api/openapi.yaml)

### Customers API (puerto 3001)

| Método | Ruta | Auth | Descripción |
|---|---|---|---|
| GET | /health | — | Health check |
| POST | /customers | JWT | Crear cliente |
| GET | /customers | JWT | Listar (búsqueda + cursor) |
| GET | /customers/:id | JWT | Detalle de cliente |
| PUT | /customers/:id | JWT | Actualizar cliente |
| DELETE | /customers/:id | JWT | Soft-delete |
| GET | /internal/customers/:id | SERVICE_TOKEN | Uso interno |

### Orders API (puerto 3002)

| Método | Ruta | Auth | Descripción |
|---|---|---|---|
| GET | /health | — | Health check |
| POST | /products | JWT | Crear producto |
| GET | /products | JWT | Listar productos |
| GET | /products/:id | JWT | Detalle de producto |
| PATCH | /products/:id | JWT | Actualizar precio/stock |
| POST | /orders | JWT | Crear orden (transacción) |
| GET | /orders | JWT | Listar órdenes con filtros |
| GET | /orders/:id | JWT | Detalle con items |
| POST | /orders/:id/confirm | JWT | Confirmar (idempotente) |
| POST | /orders/:id/cancel | JWT | Cancelar con reglas |

### Lambda Orquestador (puerto 3000)

| Método | Ruta | Auth | Descripción |
|---|---|---|---|
| POST | /orchestrator/create-and-confirm-order | — | Crear + confirmar orden |

---

## Ejemplos cURL — Lambda Orquestador

### 1. Request exitoso

Crea y confirma una orden para TechStart SAS (`customer_id=2`) con 2 unidades
de Wireless Mouse (`product_id=2`, precio: 29.99). Total esperado: **59.98**.

```bash
curl -s -X POST http://localhost:3000/orchestrator/create-and-confirm-order \
  -H "Content-Type: application/json" \
  -d '{
    "customer_id": 2,
    "items": [{ "product_id": 2, "qty": 2 }],
    "idempotency_key": "demo-key-001",
    "correlation_id": "req-001"
  }' | jq
```

Respuesta esperada:
```json
{
  "success": true,
  "correlationId": "req-001",
  "data": {
    "customer": {
      "id": 2,
      "name": "TechStart SAS",
      "email": "contact@techstart.io",
      "phone": "0990681507"
    },
    "order": {
      "id": 2,
      "status": "CONFIRMED",
      "total": 59.98,
      "items": [{ "product_id": 2, "qty": 2, "unit_price": 29.99, "subtotal": 59.98 }]
    }
  }
}
```

### 2. Request con cliente inexistente

Muestra el comportamiento cuando el cliente no existe. Se retorna `failedStep`
para identificar exactamente en qué paso falló el flujo.

```bash
curl -s -X POST http://localhost:3000/orchestrator/create-and-confirm-order \
  -H "Content-Type: application/json" \
  -d '{
    "customer_id": 999,
    "items": [{ "product_id": 2, "qty": 1 }],
    "idempotency_key": "demo-key-002",
    "correlation_id": "req-002"
  }' | jq
```

Respuesta esperada:
```json
{
  "success": false,
  "correlationId": "req-002",
  "failedStep": "validate_customer",
  "error": "Customer not found"
}
```

### 3. Request repetido con el mismo idempotency_key (idempotencia)

Re-enviar exactamente el mismo request del ejemplo 1 devuelve la misma
respuesta sin crear una orden nueva ni ejecutar ninguna lógica de negocio.

```bash
curl -s -X POST http://localhost:3000/orchestrator/create-and-confirm-order \
  -H "Content-Type: application/json" \
  -d '{
    "customer_id": 2,
    "items": [{ "product_id": 2, "qty": 2 }],
    "idempotency_key": "demo-key-001",
    "correlation_id": "req-001"
  }' | jq
```

Respuesta esperada: idéntica a la del ejemplo 1. La orden **no** se duplica.
El sistema detecta la `idempotency_key` ya procesada y devuelve el resultado
almacenado directamente desde la tabla `idempotency_keys`.

---

## Limitaciones conocidas

### Idempotencia del Lambda Orquestador

El Lambda orquestador no implementa idempotencia propia a nivel de
orquestación. Si el mismo request es enviado múltiples veces con la
misma `idempotency_key`, cada reintento creará una orden nueva en
estado `CREATED` antes de intentar confirmar.

La idempotencia está garantizada únicamente en el endpoint
`POST /orders/:id/confirm` de Orders API: si la confirmación ya fue
procesada con esa key, se devuelve la misma respuesta sin reejecutar
la lógica. Sin embargo, la orden huérfana creada en el reintento
queda en estado `CREATED` y debe cancelarse manualmente.

**Impacto:** Reintentos al Lambda con la misma key pueden generar
órdenes huérfanas en estado CREATED.

**Mitigación:** Las órdenes huérfanas pueden cancelarse via
`POST /orders/:id/cancel`, lo que restaura el stock automáticamente.

**Solución futura:** Implementar idempotencia propia en el Lambda
consultando la tabla `idempotency_keys` antes de ejecutar el flujo
de creación.
