"""Publicación de la API en Hugging Face Spaces (ticket 8.3, ADR 0001).

Sin red ni Docker (pasa en la CI): comprueba que `docker/hf.Dockerfile` no mete los artefactos de M5
en la imagen y que `docker/publicar_hf.sh --dry-run` arma un repo de Space sin datos ni secretos.
"""

import os
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
HF_DOCKERFILE = ROOT / "docker" / "hf.Dockerfile"
PUBLICAR = ROOT / "docker" / "publicar_hf.sh"


def _instrucciones(dockerfile: Path) -> list[str]:
    return [
        line.strip()
        for line in dockerfile.read_text(encoding="utf-8").splitlines()
        if line.strip() and not line.strip().startswith("#")
    ]


def test_hf_dockerfile_no_copia_artefactos_y_usa_directorio_escribible() -> None:
    instrucciones = _instrucciones(HF_DOCKERFILE)
    copias = [line for line in instrucciones if line.startswith("COPY")]
    assert copias, "el Dockerfile debe copiar el código"
    assert not any("artifacts" in line for line in copias)
    assert "ENV DEMANDCAST_ARTIFACTS_DIR=/tmp/artifacts" in instrucciones
    assert "USER appuser" in instrucciones
    assert any("--uid 1000" in line for line in instrucciones)
    assert any(line.startswith("EXPOSE 8000") for line in instrucciones)


@pytest.fixture(scope="module")
def staging(tmp_path_factory: pytest.TempPathFactory):
    if shutil.which("bash") is None:
        pytest.skip("hace falta bash")
    destino = tmp_path_factory.mktemp("space") / "repo"
    resultado = subprocess.run(
        ["bash", str(PUBLICAR), "--dry-run", str(destino)],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    return destino, resultado


def _repo(staging) -> Path:
    destino, resultado = staging
    assert resultado.returncode == 0, resultado.stderr
    return destino


def test_dry_run_arma_el_repo_del_space(staging) -> None:
    repo = _repo(staging)
    for relativo in (
        "Dockerfile",
        "README.md",
        "pyproject.toml",
        "uv.lock",
        "src/demandcast/api/app.py",
        "docs/resultados/resumen_backtesting.json",
    ):
        assert (repo / relativo).is_file(), f"falta {relativo}"
    assert (repo / "Dockerfile").read_text(encoding="utf-8") == HF_DOCKERFILE.read_text(
        encoding="utf-8"
    )


def test_dry_run_readme_con_cabecera_de_space(staging) -> None:
    repo = _repo(staging)
    lineas = (repo / "README.md").read_text(encoding="utf-8").splitlines()
    assert lineas[0] == "---"
    cierre = lineas.index("---", 1)
    cabecera = lineas[1:cierre]
    assert "sdk: docker" in cabecera
    assert "app_port: 8000" in cabecera


def test_dry_run_sin_datos_secretos_ni_artefactos(staging) -> None:
    repo = _repo(staging)
    rutas = [path.relative_to(repo).as_posix() for path in repo.rglob("*")]
    prohibidas = [
        ruta
        for ruta in rutas
        if ruta.startswith(("artifacts", "data", "tests", "notebooks", "video", "frontend"))
        or ruta.endswith((".parquet", ".duckdb", ".pyc"))
        or Path(ruta).name.startswith(".env")
        or "__pycache__" in ruta
    ]
    assert prohibidas == []


def test_dry_run_rechaza_destino_existente_no_vacio(tmp_path: Path) -> None:
    (tmp_path / "otro.txt").write_text("x", encoding="utf-8")
    resultado = subprocess.run(
        ["bash", str(PUBLICAR), "--dry-run", str(tmp_path)],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert resultado.returncode != 0
    assert (tmp_path / "otro.txt").exists()


def _uvx_falso(bin_dir: Path, registro: Path) -> None:
    """`uvx` sin red: guarda sus argumentos y lo que hay en la carpeta que se sube."""
    uvx = bin_dir / "uvx"
    uvx.write_text(
        "#!/usr/bin/env bash\n"
        f'printf "%s\\n" "$@" > "{registro}"\n'
        'carpeta="$6"\n'
        f'[[ -f "$carpeta/Dockerfile" ]] && echo "DOCKERFILE_PRESENTE" >> "{registro}"\n'
        "exit 0\n",
        encoding="utf-8",
    )
    uvx.chmod(0o755)


def test_publicacion_real_sale_bien_y_limpia_el_temporal(tmp_path: Path) -> None:
    """Regresión: el `trap` con una variable `local` fallaba al salir y dejaba el temporal."""
    if shutil.which("bash") is None:
        pytest.skip("hace falta bash")
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    temporal = tmp_path / "tmp"
    temporal.mkdir()
    registro = tmp_path / "uvx_args.txt"
    _uvx_falso(bin_dir, registro)
    entorno = {
        **os.environ,
        "PATH": f"{bin_dir}{os.pathsep}{os.environ['PATH']}",
        "TMPDIR": str(temporal),
    }
    resultado = subprocess.run(
        ["bash", str(PUBLICAR)], cwd=ROOT, env=entorno, capture_output=True, text=True, check=False
    )
    assert resultado.returncode == 0, resultado.stderr
    assert "unbound variable" not in resultado.stderr
    assert list(temporal.iterdir()) == [], "el temporal debe borrarse entero"
    args = registro.read_text(encoding="utf-8").splitlines()
    assert "DOCKERFILE_PRESENTE" in args
    assert args[0] == "--from"
    assert args[1].startswith("huggingface_hub==")
    assert args[2] == "hf"
    assert "--delete" in args
    assert args[args.index("--delete") + 1] == "*"
    sha = subprocess.run(
        ["git", "rev-parse", "--short", "HEAD"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=True,
    ).stdout.strip()
    mensaje = args[args.index("--commit-message") + 1]
    assert sha in mensaje


@pytest.mark.parametrize("dockerfile", ["api.Dockerfile", "hf.Dockerfile"])
def test_uvicorn_sin_access_log(dockerfile: str) -> None:
    """El log JSON propio sustituye al de Uvicorn, que volcaría IP y `/explain/<id>`."""
    cmd = [
        line for line in _instrucciones(ROOT / "docker" / dockerfile) if line.startswith("CMD [")
    ]
    assert len(cmd) == 1
    assert '"--no-access-log"' in cmd[0]


def test_compose_solo_publica_puertos_en_localhost() -> None:
    puertos = [
        line.strip().strip("- ").strip('"')
        for line in (ROOT / "compose.yaml").read_text(encoding="utf-8").splitlines()
        if line.strip().startswith('- "') and ":" in line
    ]
    assert puertos, "compose.yaml debe publicar algún puerto"
    assert all(puerto.startswith("127.0.0.1:") for puerto in puertos), puertos


def test_publicar_hf_fija_la_version_de_huggingface_hub() -> None:
    texto = PUBLICAR.read_text(encoding="utf-8")
    assert re.search(r'HF_UV_VERSION="huggingface_hub==\d+\.\d+\.\d+"', texto)
