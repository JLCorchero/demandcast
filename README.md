<p align="center"><img src="docs/assets/demandcast-lockup.svg" alt="DemandCast" width="300"></p>

# DemandCast: previsión de demanda retail optimizada en euros

[![CI](https://github.com/JLCorchero/demandcast/actions/workflows/ci.yml/badge.svg)](https://github.com/JLCorchero/demandcast/actions/workflows/ci.yml)

Previsión de ventas diarias a 28 días para retail, con el error del modelo traducido a euros perdidos por roturas de stock y por sobrestock. DuckDB y SQL preparan los datos y parte de las features; un modelo global LightGBM genera previsiones puntuales, intervalos calibrados con CQR (corrige su anchura con los errores observados) y una política de pedido óptima, validados con backtesting temporal de origen móvil.

- **Dashboard:** <https://demand-cast1.vercel.app>
- **API (Swagger):** <https://jlcorchero-demandcast-api.hf.space/docs>
- **Vídeo (45 s):** <https://lnkd.in/p/eRfTbwZa> (en LinkedIn)

![DemandCast: resumen ejecutivo y política de inventario óptima](docs/assets/demandcast-dashboard.png)

## El problema

En reposición retail, equivocarse por defecto (rotura de stock) cuesta mucho más que equivocarse por exceso (sobrestock). Optimizar solo métricas simétricas como MAE (error medio en unidades) o WAPE (error total entre ventas totales) ignora esa asimetría: hace falta traducir la incertidumbre de la demanda a una decisión de pedido en euros.

DemandCast trabaja sobre el subconjunto de M5 Forecasting (Walmart) de la tienda **CA_1** y las categorías **FOODS**, **HOUSEHOLD** y **HOBBIES**: 3.049 series diarias de 1.941 días (2011-01-29 a 2016-05-22).

### Supuestos de coste

Los costes son supuestos documentados, no datos de Walmart. Rotura = margen bruto × precio (FOODS 30 %, HOUSEHOLD 35 %, HOBBIES 40 %); sobrestock = merma y almacenaje como % del precio (10 %, 3 % y 3 %); se calcula por día y serie, sin compensar errores entre días. Detalle y sensibilidad en [coste](docs/resultados/coste.md).

## Arquitectura

```mermaid
flowchart LR
    M5[M5 Kaggle<br/>4,78M filas] --> DB[DuckDB + SQL<br/>features desde origen]
    DB --> BT[Backtesting W1–W4<br/>baselines · LightGBM · CQR]
    BT --> ML[MLflow + Informes<br/>WAPE · € · Bootstrap · SHAP]
    DB --> TR[Entrenamiento final<br/>8 boosters · 65 MB]
    TR --> API[API FastAPI<br/>Hugging Face Spaces]
    API --> UI[Dashboard React + What-If<br/>Vercel]
```

- **Datos y features:** DuckDB y SQL (`sql/01` a `sql/06`) procesan 4,78M filas de M5 para construir `sales_daily`, `features_daily` y `future_features` desde el origen temporal sin fugas.
- **Modelado y calibración:** LightGBM global genera previsiones puntuales, intervalos calibrados con CQR (80 % y 95 %) y el cuantil de pedido óptimo τ* (τ_c en el código, τ en los informes), validados en 4 ventanas de backtesting temporal (W1–W4) y registrados en MLflow.
- **Entrenamiento final y API:** 8 boosters (65 MB) servidos con FastAPI en un Space Docker de Hugging Face (`/health`, `/overview`, `/series`, `/forecast`, `/explain`, `/summary`), con alertas explícitas (`warning`) para series obsoletas.
- **Dashboard:** SPA estática en React, TypeScript, Vite, Tailwind y Recharts desplegada en Vercel (CORS), con cuatro vistas: resumen de la tienda con alertas, detalle de producto (previsión, banda del 80 %, pedido y SHAP, que mide cuánto pesa cada variable), simulador de costes (What-If) y backtesting por ventana. Si el Space se duerme, carga al instante con el resumen del backtesting y muestra «Despertando la API…» mientras arranca.

## Resultados

Media de 4 ventanas de backtesting de 28 días con origen móvil e historia expansiva (nunca un split aleatorio). Coste en € por ventana para toda la tienda, con los supuestos de [coste](docs/resultados/coste.md).

| Modelo | WAPE | MAE | RMSE | Coste medio (€/ventana) |
| :--- | ---: | ---: | ---: | ---: |
| naive (repetir el último día) | 1,034 | 1,542 | 3,309 | 74.249 |
| naive estacional (7 días; repetir la semana anterior) | 0,875 | 1,306 | 2,778 | 77.742 |
| media móvil (28 días) | 0,748 | 1,118 | 2,280 | 66.825 |
| LightGBM con lag 28 (ventas de hace 28 días o más) | 0,743 | 1,109 | 2,188 | 65.972 |
| **LightGBM directo** | **0,725** | **1,083** | **2,159** | **64.649** |

Política de pedido (cuantil de coste óptimo τ* de LightGBM cuantílico + calibración CQR): **44.797 €/ventana**, un **30,7 %** menos que pedir la previsión del LightGBM directo.

- **Intervalos** (LightGBM cuantílico con CQR, media de las 4 ventanas): el intervalo nominal del 80 % cubre el 87,2 % y el del 95 %, el 96,3 %. Redondeados a enteros hacia fuera, cubren el 95,4 % y el 98,5 %. Detalle en [intervalos](docs/resultados/intervalos.md).
- **Bootstrap** (pareado por serie, 10.000 remuestreos, IC 95 %; [bootstrap](docs/resultados/bootstrap.md)):
  - LightGBM directo frente a la media móvil: **mejora** (el IC 95 % no incluye el 0) en WAPE (−0,023) y en € (2.176 €/ventana). Ver [modelos](docs/resultados/modelos.md).
  - LightGBM con lag 28 frente a la media móvil: **no concluyente** en WAPE (el IC incluye 0) y **mejora** en € (853 €/ventana; el IC no incluye el 0).
  - Pedir el cuantil τ* frente al LightGBM directo: **mejora** (19.852 €/ventana; el IC no incluye el 0).

Cifras tomadas de [`resumen_backtesting.json`](docs/resultados/resumen_backtesting.json) *(los informes en Markdown pueden diferir en ≤ 3 € por plataforma de entrenamiento de LightGBM)*.

### Hallazgos

- **La política de pedido importa mucho más que afinar el modelo:** pedir el cuantil τ* ahorra un 30,7 % del coste (19.852 €/ventana), frente a los 2.176 €/ventana de cambiar la media móvil por LightGBM ([coste](docs/resultados/coste.md)).
- **El naive estacional gana en series de poca venta e intermitentes**, y no por la estacionalidad semanal: copia los ceros, que es la mediana de esas series y lo que premia el error absoluto ([naive estacional](docs/resultados/naive_estacional.md)).
- **SHAP y detección de series obsoletas:** las ventas hasta el origen explican el 58,9 % de |φ| e `item_id` es la segunda variable (16,4 %), porque memoriza el nivel histórico de cada serie ([SHAP](docs/resultados/shap.md)). Este análisis destapó 62 series sin ventas durante ≥ 28 días que seguían recibiendo previsión alta: la API emite una alerta (`warning`) explícita para que el comprador decida, sin alterar a mano la política validada en el backtesting.

## Decisiones clave

| Referencia | Decisión |
|---|---|
| [ADR 0001](docs/adr/0001-hosting-api-hf-spaces.md) | Hosting de la API en Space Docker de Hugging Face (`cpu-basic`) con artefactos en repo privado: coste marginal 0 €, tope duro natural y sin exponer artefactos derivados de M5 |
| [coste](docs/resultados/coste.md) · [intervalos](docs/resultados/intervalos.md) | Política de pedido con cuantil de coste óptimo τ* (LightGBM cuantílico + CQR): ahorra 19.852 €/ventana (30,7 %) frente a pedir la previsión puntual |
| [bootstrap](docs/resultados/bootstrap.md) | Validación temporal mediante backtesting multi-origen móvil (W1–W4) con historia expansiva y bootstrap pareado por serie para evitar fugas temporales |
| [SHAP](docs/resultados/shap.md) | Alerta (`warning`) en la API para las 62 series con ≥ 28 días sin ventas detectadas vía SHAP, sin alterar a mano la política validada |

## Coste y despliegue

| Concepto | Coste |
|---|---|
| Ejecución local completa | 0 € |
| API: Space Docker en Hugging Face (`cpu-basic`) + repo privado de artefactos | 0 €/mes |
| Dashboard: Vercel (plan gratuito) | 0 €/mes |

El Space de Hugging Face solo contiene el código: los artefactos del modelo viven en un repo privado de Hugging Face fijados a una revisión y la API los descarga al arrancar. La API escribe una línea de log JSON por petición, no hay ping horario a `/health` (el Space duerme tras 48 h sin visitas y despierta bajo demanda) y el dashboard se despliega en Vercel con cada push a `main`. Decisión en [ADR 0001](docs/adr/0001-hosting-api-hf-spaces.md), guía principal en [`docs/despliegue_hf.md`](docs/despliegue_hf.md) y plan B en Azure Container Apps en [`docs/despliegue.md`](docs/despliegue.md).

## Ejecución local

Requisitos: [`uv`](https://docs.astral.sh/uv/), Node para el dashboard, Docker (opcional) y cuenta de Kaggle para descargar M5.

```bash
# Con Docker (necesita artifacts/forecast/, que se copia a la imagen):
docker compose up -d --build --wait   # API en :8000 y dashboard en :8501
uv run python docker/humo.py          # prueba de humo
docker compose down

# Sin Docker:
uv sync --all-extras
uv run --extra api uvicorn demandcast.api.app:app                          # API en :8000
cd frontend && npm ci && VITE_API_URL=http://localhost:8000 npm run dev    # dashboard en :5173
```

El dashboard toma la URL de la API de `VITE_API_URL` al compilar (en Docker, de `DEMANDCAST_API_URL` al arrancar). La API busca los artefactos en `DEMANDCAST_ARTIFACTS_DIR` (por defecto `artifacts/forecast`), el resumen en `DEMANDCAST_SUMMARY_PATH` y admite los orígenes de `DEMANDCAST_CORS_ORIGINS` (lista por comas; si falta, solo `http://localhost:5173` y `http://localhost:8501`; `*` hay que pedirlo explícitamente).

Verificación y CI:

```bash
uv run ruff check .
uv run ruff format --check .
uv run pytest
cd frontend && npm run build && node --test --experimental-strip-types src/lib/contrato.test.ts
```

Los tests de contrato comprueban que los tipos del dashboard (`types/api.ts`) coinciden campo a campo y con la misma nulabilidad con los esquemas de la API (`api/esquemas.py`), y que `fallbackSummary.ts` es copia exacta de `resumen_backtesting.json`. La CI de GitHub Actions ejecuta lo mismo en cada push y PR a `main`, en un clon limpio sin datos (los tests marcados `datos_reales` se omiten si no se ha descargado M5).

### Datos, artefactos y backtesting

1. Autentícate en Kaggle con OAuth (`uv run kaggle auth login`; también sirven `KAGGLE_API_TOKEN`, `~/.kaggle/access_token` o el legacy `~/.kaggle/kaggle.json`, que tiene prioridad sobre OAuth) y acepta las reglas de [M5 Forecasting - Accuracy](https://www.kaggle.com/competitions/m5-forecasting-accuracy).
2. Descarga, carga en DuckDB y reproduce el entrenamiento o el backtesting:

```bash
uv run python data/descargar_m5.py                            # idempotente (--paso filtrar | --forzar)
uv run python -m demandcast.features.cargar_duckdb            # ejecuta sql/01 a sql/06 (~35 s) -> data/demandcast.duckdb
uv run python -m demandcast.models.entrenamiento_final        # artefactos finales (~23 min; --no-mlflow para omitir MLflow)
uv run python -m demandcast.evaluation.ejecutar_backtesting   # 5 modelos x 4 ventanas (~14 min)
uv run python -m demandcast.evaluation.ejecutar_cuantiles     # cuantílicos para intervalos y pedido
uv run python -m demandcast.evaluation.informe_modelos        # también informe_baselines, _coste, _intervalos y _bootstrap
```

`sales_daily` tiene una fila por producto y día (calendario, SNAP de California y precio semanal, desde la primera semana con precio de cada producto); `features_daily` y `future_features` añaden las variables del modelo. Las consultas de análisis están en `sql/10` a `sql/19` y la exploración, en `notebooks/`.

## Limitaciones

- **Alcance del dataset:** una sola tienda (CA_1) y tres categorías; no se sabe si los resultados se mantienen en otras.
- **Supuesto de CQR:** supone intercambiabilidad, que en series temporales no se cumple; es una corrección empírica y la cobertura se mide fuera de la calibración.
- **Licencia de M5:** los datos y los artefactos no van a Git por las condiciones de la competición.

## Estructura

```text
.github/workflows/    CI (ruff, pytest, build y tests de contrato del dashboard)
data/                 Script de descarga (raw/, interim/ y la base DuckDB no van a Git)
docker/               Dockerfiles de la API y del dashboard (nginx), humo y publicación en GHCR
frontend/             Dashboard React (Vite); vercel.json para el despliegue
docs/                 Guía de despliegue, resultados/ (informes, JSON y gráficos) y diseños
notebooks/            Exploración
sql/                  Consultas numeradas de DuckDB (carga, features y análisis)
src/demandcast/
  api/                API (/health, /overview, /series, /forecast, /explain, /summary)
  evaluation/         Backtesting, métricas, coste, intervalos, bootstrap e informes
  features/           Carga en DuckDB y features
  models/             Baselines, LightGBM, entrenamiento final, inferencia y SHAP
tests/                Pruebas automatizadas
compose.yaml          API y dashboard en local con Docker
```

`artifacts/` (modelos finales) y `mlruns/` se generan en local y no van a Git.

## Licencia

El código se publica bajo la licencia [MIT](LICENSE). Los datos de M5 no se incluyen y siguen sujetos a las condiciones de la competición en Kaggle.
