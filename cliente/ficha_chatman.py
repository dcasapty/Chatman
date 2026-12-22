#!/usr/bin/env python3
"""Arma la «ficha» de un sistema hermano y, si se le pide, la envía a Chatman.

La ficha es un JSON con lo que el sistema TIENE (módulos, componentes y herramientas del asistente), leído del
código sin ejecutarlo. No lee la base de datos ni ningún secreto, y no manda nombres de clientes ni cifras del negocio.

Uso:
    python3 ficha_chatman.py --sistema dcasa --repo /ruta/al/repo --salida ficha.json
    CHATMAN_LLAVE=... python3 ficha_chatman.py --sistema dcasa --repo . --enviar https://chatman.ejemplo/ingesta

Solo biblioteca estándar: corre en cualquier CI sin instalar nada. Hay UNA copia de este archivo (en el repositorio
de Chatman); cada sistema la usa fijada a un commit, para que no existan tres versiones distintas.
"""
import argparse
import ast
import datetime
import hashlib
import json
import os
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

FICHA_VERSION = 1
# Carpetas del repositorio que no son módulos de Odoo pero sí se comparan entre hermanas.
COMPONENTES = ('edge', 'juan', 'puente-wa', 'docker', 'scripts')
CARPETAS_IGNORADAS = {'node_modules', '__pycache__', '.wrangler', '.git', 'dist', '.pytest_cache', '.ruff_cache'}
EXTENSIONES_IGNORADAS = ('.pyc', '.pyo', '.log')
MAX_ARCHIVOS_POR_PIEZA = 4000
MAX_TEXTO = 1200
DECORADOR = 'herramienta'
# Los argumentos del decorador ``@herramienta`` que le sirven a Chatman (el resto no se manda).
ARGUMENTOS_POSICIONALES = ('nombre', 'descripcion')


def _huella_de_bytes(datos):
    """Texto: se normalizan los fines de línea y los espacios al final (un archivo guardado en Windows no es
    «distinto»). Binario: tal cual."""
    try:
        texto = datos.decode('utf-8')
    except UnicodeDecodeError:
        return hashlib.sha256(datos).hexdigest()
    lineas = [linea.rstrip() for linea in texto.replace('\r\n', '\n').replace('\r', '\n').split('\n')]
    return hashlib.sha256('\n'.join(lineas).strip('\n').encode('utf-8')).hexdigest()


def _archivos_de(carpeta):
    """Rutas relativas (con «/») de los archivos de una carpeta, ordenadas, sin lo que no es código."""
    rutas = []
    for raiz, carpetas, archivos in os.walk(carpeta):
        carpetas[:] = sorted(c for c in carpetas if c not in CARPETAS_IGNORADAS)
        for nombre in sorted(archivos):
            if nombre.endswith(EXTENSIONES_IGNORADAS):
                continue
            completa = os.path.join(raiz, nombre)
            if os.path.islink(completa) or not os.path.isfile(completa):
                continue
            rutas.append(os.path.relpath(completa, carpeta).replace(os.sep, '/'))
    return rutas


def huellas_de_carpeta(carpeta):
    """``({ruta: huella corta}, huella de la carpeta entera)``. La huella de la carpeta sale de las rutas y sus
    huellas: dos carpetas con los mismos archivos e igual contenido dan la misma."""
    archivos = {}
    for ruta in _archivos_de(carpeta)[:MAX_ARCHIVOS_POR_PIEZA]:
        with open(os.path.join(carpeta, ruta), 'rb') as f:
            archivos[ruta] = _huella_de_bytes(f.read())[:12]
    total = hashlib.sha256()
    for ruta in sorted(archivos):
        total.update(f'{ruta}\0{archivos[ruta]}\n'.encode('utf-8'))
    return archivos, total.hexdigest()[:16]


def _literal(nodo):
    """El valor de un nodo si es un literal (también cadenas pegadas con «+» o una al lado de otra); si no, None."""
    try:
        return ast.literal_eval(nodo)
    except (ValueError, TypeError, SyntaxError, MemoryError, RecursionError):
        return None


def _es_el_decorador(nodo):
    if not isinstance(nodo, ast.Call):
        return False
    funcion = nodo.func
    return (isinstance(funcion, ast.Name) and funcion.id == DECORADOR) or \
        (isinstance(funcion, ast.Attribute) and funcion.attr == DECORADOR)


def herramientas_de_archivo(ruta, modulo):
    """Las herramientas declaradas con ``@herramienta(...)`` en un archivo de Python. Se lee el árbol del código
    (``ast``): no se importa ni se ejecuta nada."""
    with open(ruta, 'rb') as f:
        fuente = f.read().decode('utf-8', errors='replace')
    try:
        arbol = ast.parse(fuente)
    except SyntaxError:
        return []
    encontradas = []
    for nodo in ast.walk(arbol):
        if not isinstance(nodo, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        for decorador in nodo.decorator_list:
            if not _es_el_decorador(decorador):
                continue
            datos = {}
            for clave, valor in zip(ARGUMENTOS_POSICIONALES, decorador.args):
                datos[clave] = _literal(valor)
            for argumento in decorador.keywords:
                if argumento.arg:
                    datos[argumento.arg] = _literal(argumento.value)
            nombre = datos.get('nombre')
            if not isinstance(nombre, str) or not nombre:
                continue
            parametros = datos.get('parametros')
            cuerpo = ast.get_source_segment(fuente, nodo) or ''
            encontradas.append({
                'nombre': nombre,
                'descripcion': str(datos.get('descripcion') or '')[:MAX_TEXTO],
                'nivel': str(datos.get('nivel') or 'lectura'),
                'categoria': str(datos.get('categoria') or 'general'),
                'modulo': modulo,
                'agentes': bool(datos.get('agentes')),
                'parametros': sorted(parametros) if isinstance(parametros, dict) else [],
                # La huella cubre el decorador Y el cuerpo: cambia si cambia lo que la herramienta hace.
                'huella': _huella_de_bytes((ast.dump(decorador) + '\n' + cuerpo).encode('utf-8'))[:16],
            })
    return encontradas


def _manifiesto(carpeta):
    ruta = os.path.join(carpeta, '__manifest__.py')
    if not os.path.isfile(ruta):
        return None
    with open(ruta, 'rb') as f:
        try:
            valor = ast.literal_eval(f.read().decode('utf-8', errors='replace'))
        except (ValueError, SyntaxError):
            return {}
    return valor if isinstance(valor, dict) else {}


def leer_modulos(repo):
    """Los módulos propios (``addons/*`` con ``__manifest__.py``) y todas sus herramientas."""
    modulos, herramientas = [], []
    carpeta_addons = os.path.join(repo, 'addons')
    if not os.path.isdir(carpeta_addons):
        return modulos, herramientas
    for nombre in sorted(os.listdir(carpeta_addons)):
        carpeta = os.path.join(carpeta_addons, nombre)
        manifiesto = _manifiesto(carpeta) if os.path.isdir(carpeta) else None
        if manifiesto is None:
            continue
        archivos, huella = huellas_de_carpeta(carpeta)
        depende = manifiesto.get('depends')
        modulos.append({
            'nombre': nombre,
            'version': str(manifiesto.get('version') or ''),
            'titulo': str(manifiesto.get('name') or '')[:200],
            'depende': sorted(str(d) for d in depende) if isinstance(depende, (list, tuple)) else [],
            'huella': huella,
            'n_archivos': len(archivos),
            'n_pruebas': sum(1 for r in archivos if r.startswith('tests/') and r.rsplit('/', 1)[-1].startswith('test_')),
            'n_migraciones': sum(1 for r in archivos if r.startswith('migrations/') and r.endswith('.py')),
            'archivos': archivos,
        })
        for ruta in archivos:
            if ruta.endswith('.py') and not ruta.startswith('tests/'):
                herramientas.extend(herramientas_de_archivo(os.path.join(carpeta, ruta), nombre))
    # Un mismo nombre declarado dos veces (un módulo que amplía a otro): queda la última, y se anota en cuáles está.
    por_nombre = {}
    for herramienta in herramientas:
        anterior = por_nombre.get(herramienta['nombre'])
        herramienta['modulos'] = sorted({*(anterior['modulos'] if anterior else []), herramienta['modulo']})
        por_nombre[herramienta['nombre']] = herramienta
    return modulos, [por_nombre[n] for n in sorted(por_nombre)]


def leer_componentes(repo):
    componentes = []
    for nombre in COMPONENTES:
        carpeta = os.path.join(repo, nombre)
        if not os.path.isdir(carpeta):
            continue
        archivos, huella = huellas_de_carpeta(carpeta)
        version = ''
        paquete = os.path.join(carpeta, 'package.json')
        if os.path.isfile(paquete):
            try:
                with open(paquete, encoding='utf-8') as f:
                    version = str(json.load(f).get('version') or '')
            except (ValueError, OSError):
                version = ''
        componentes.append({
            'nombre': nombre, 'version': version, 'titulo': '', 'depende': [], 'huella': huella,
            'n_archivos': len(archivos),
            'n_pruebas': sum(1 for r in archivos if '.test.' in r or r.rsplit('/', 1)[-1].startswith('test_')),
            'n_migraciones': 0, 'archivos': archivos,
        })
    return componentes


def _git(repo, *argumentos):
    try:
        salida = subprocess.run(['git', '-C', repo, *argumentos], capture_output=True, text=True, timeout=30, check=False)
    except (OSError, subprocess.SubprocessError):
        return ''
    return salida.stdout.strip() if salida.returncode == 0 else ''


def leer_commit(repo):
    return {
        'sha': os.environ.get('GITHUB_SHA') or _git(repo, 'rev-parse', 'HEAD'),
        'fecha': _git(repo, 'log', '-1', '--format=%cI'),
        'rama': os.environ.get('GITHUB_REF_NAME') or _git(repo, 'rev-parse', '--abbrev-ref', 'HEAD'),
    }


MAX_COMMITS = 300


def leer_commits(repo):
    """Los commits recientes de la rama (identificador y fecha, nunca el mensaje ni el autor): con ellos Chatman puede
    comprobar que el commit que cita un agente existe de verdad."""
    lineas = _git(repo, 'log', f'-{MAX_COMMITS}', '--format=%H %cI').splitlines()
    return [{'sha': sha, 'fecha': fecha} for sha, _, fecha in (linea.partition(' ') for linea in lineas) if sha]


def armar_ficha(sistema, repo, ahora=None):
    modulos, herramientas = leer_modulos(repo)
    ahora = ahora or datetime.datetime.now(datetime.timezone.utc)
    return {
        'ficha_version': FICHA_VERSION,
        'sistema': sistema,
        'generada': ahora.strftime('%Y-%m-%dT%H:%M:%SZ'),
        'commit': leer_commit(repo),
        'commits': leer_commits(repo),
        'modulos': modulos,
        'componentes': leer_componentes(repo),
        'herramientas': herramientas,
    }


CONTEXTO_VERSION = 1
MAX_TEXTO_DE_INCIDENTE = 8000
MAX_INCIDENTES = 500
DOCUMENTO_DE_CONTEXTO = os.path.join('docs', 'CONTEXTO_AGENTICO.md')


def partir_contexto(texto):
    """Parte el documento de contexto por sus títulos. Cada «###» es un incidente; un «##» sin «###» dentro (o con
    una introducción larga) también lo es. Lo que pasa del tope se recorta y se marca: nada se corta en silencio."""
    incidentes = []
    seccion, titulo, lineas, dentro_de_codigo = '', '', [], False

    def cerrar():
        cuerpo = '\n'.join(lineas).strip()
        # Una introducción de dos líneas bajo un «##» que solo agrupa no es un incidente.
        if titulo and cuerpo and (titulo != seccion or len(cuerpo) >= 200):
            cortado = len(cuerpo) > MAX_TEXTO_DE_INCIDENTE
            incidentes.append({'seccion': '' if titulo == seccion else seccion, 'titulo': titulo[:240],
                               'texto': cuerpo[:MAX_TEXTO_DE_INCIDENTE], 'cortado': cortado})

    for linea in texto.splitlines():
        if linea.lstrip().startswith('```'):
            dentro_de_codigo = not dentro_de_codigo
        if not dentro_de_codigo and linea.startswith('## '):
            cerrar()
            seccion = titulo = linea[3:].strip()
            lineas = []
        elif not dentro_de_codigo and linea.startswith('### '):
            cerrar()
            titulo, lineas = linea[4:].strip(), []
        else:
            lineas.append(linea)
    cerrar()
    return incidentes


def armar_contexto(sistema, repo):
    """El documento de contexto del sistema, partido. Devuelve ``None`` si el repositorio no lo tiene."""
    ruta = os.path.join(repo, DOCUMENTO_DE_CONTEXTO)
    if not os.path.isfile(ruta):
        return None
    with open(ruta, encoding='utf-8', errors='replace') as f:
        incidentes = partir_contexto(f.read())
    return {'contexto_version': CONTEXTO_VERSION, 'sistema': sistema, 'commit': leer_commit(repo)['sha'],
            'incidentes': incidentes[:MAX_INCIDENTES], 'sobraron': max(0, len(incidentes) - MAX_INCIDENTES)}


def enviar(ficha, url, llave, sufijo=''):
    """POST de la ficha. Devuelve ``(código HTTP, texto de la respuesta)``. La llave va en la cabecera, nunca en
    la dirección ni en un registro."""
    cuerpo = json.dumps(ficha, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    # La dirección lleva el sistema al final (/ingesta/dcasa): Chatman comprueba la llave antes de leer el cuerpo.
    destino = url.rstrip('/') + '/' + urllib.parse.quote(ficha['sistema'], safe='') + sufijo
    peticion = urllib.request.Request(destino, data=cuerpo, method='POST', headers={
        'Content-Type': 'application/json; charset=utf-8',
        'Authorization': f'Bearer {llave}',
        'User-Agent': 'ficha-chatman/1',
    })
    try:
        with urllib.request.urlopen(peticion, timeout=60) as respuesta:
            return respuesta.status, respuesta.read().decode('utf-8', errors='replace')[:500]
    except urllib.error.HTTPError as error:
        return error.code, error.read().decode('utf-8', errors='replace')[:500]


def main(argumentos=None):
    lector = argparse.ArgumentParser(description='Arma la ficha de un sistema para Chatman.')
    lector.add_argument('--sistema', required=True, help='Identificador corto del sistema (p. ej. dcasa).')
    lector.add_argument('--repo', default='.', help='Raíz del repositorio del sistema.')
    lector.add_argument('--salida', help='Archivo donde guardar la ficha (JSON).')
    lector.add_argument('--enviar', help='Dirección de /ingesta de Chatman. La llave se lee de CHATMAN_LLAVE.')
    lector.add_argument('--contexto', action='store_true',
                        help='Manda también docs/CONTEXTO_AGENTICO.md, partido por incidentes.')
    opciones = lector.parse_args(argumentos)

    ficha = armar_ficha(opciones.sistema, os.path.abspath(opciones.repo))
    print(f"Ficha de «{ficha['sistema']}»: {len(ficha['modulos'])} módulos, {len(ficha['componentes'])} componentes, "
          f"{len(ficha['herramientas'])} herramientas (commit {ficha['commit']['sha'][:8] or 'desconocido'}).")
    if opciones.salida:
        with open(opciones.salida, 'w', encoding='utf-8') as f:
            json.dump(ficha, f, ensure_ascii=False, separators=(',', ':'))
    if opciones.enviar:
        llave = os.environ.get('CHATMAN_LLAVE', '')
        if not llave:
            print('Falta la variable CHATMAN_LLAVE: no se envía.', file=sys.stderr)
            return 2
        codigo, texto = enviar(ficha, opciones.enviar, llave)
        print(f'Chatman respondió {codigo}: {texto}')
        if not 200 <= codigo < 300:
            return 1
        if opciones.contexto:
            contexto = armar_contexto(opciones.sistema, os.path.abspath(opciones.repo))
            if contexto is None:
                print(f'Este repositorio no tiene {DOCUMENTO_DE_CONTEXTO}: no se manda contexto.')
                return 0
            if contexto['sobraron']:
                print(f"Ojo: el documento tiene {contexto['sobraron']} secciones más que el tope; esas no se mandan.")
            codigo, texto = enviar(contexto, opciones.enviar, llave, '/contexto')
            print(f"Contexto ({len(contexto['incidentes'])} incidentes): Chatman respondió {codigo}: {texto}")
            return 0 if 200 <= codigo < 300 else 1
        return 0
    return 0


if __name__ == '__main__':
    sys.exit(main())
