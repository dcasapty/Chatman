#!/usr/bin/env python3
"""La puerta del repositorio público: ningún archivo puede traer datos con forma de teléfono, correo, RUC o llave.

    python3 scripts/revisar_datos.py          # revisa todo lo que está en Git; sale con 1 si encuentra algo

Las excepciones (ejemplos inventados que las pruebas necesitan) van en scripts/datos_permitidos.txt, una ruta por
línea con su motivo. Esta puerta cuida el REPOSITORIO; lo que entra a la base lo cuida src/limpiador.ts.
"""
import os
import re
import subprocess
import sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PERMITIDOS = os.path.join(RAIZ, 'scripts', 'datos_permitidos.txt')
DOMINIOS_DE_EJEMPLO = ('example', 'example.com', 'example.org', 'ejemplo.com', 'anthropic.com', 'invalid')

PATRONES = [
    ('correo', re.compile(r'[\w.+-]+@([\w-]+(?:\.[\w-]+)+)')),
    ('teléfono', re.compile(r'(?<![\w-])(?:\+?507[\s-]?)?[2-9]\d{3}-\d{4}(?![\w-])')),
    ('RUC', re.compile(r'(?<![\w-])\d{5,9}-\d{1,4}-\d{4,9}(?![\w-])')),
    ('llave', re.compile(r'\b(?:sk|pk|rk|ghp|gho|ghs|xox[abp])[-_][A-Za-z0-9_-]{16,}')),
    ('llave', re.compile(r'-----BEGIN [A-Z ]*PRIVATE KEY-----')),
]


def permitidos():
    rutas = set()
    if os.path.isfile(PERMITIDOS):
        with open(PERMITIDOS, encoding='utf-8') as f:
            for linea in f:
                linea = linea.split('#', 1)[0].strip()
                if linea:
                    rutas.add(linea)
    return rutas


def hallazgos_de(texto):
    for numero, linea in enumerate(texto.splitlines(), 1):
        for nombre, patron in PATRONES:
            for coincidencia in patron.finditer(linea):
                if nombre == 'correo' and coincidencia.group(1).lower().endswith(DOMINIOS_DE_EJEMPLO):
                    continue
                yield numero, nombre


def main():
    archivos = subprocess.run(['git', '-C', RAIZ, 'ls-files', '-z'], capture_output=True, check=True).stdout.decode().split('\0')
    saltados = permitidos()
    total = 0
    for ruta in filter(None, archivos):
        if ruta in saltados or ruta == 'package-lock.json':
            continue
        try:
            with open(os.path.join(RAIZ, ruta), encoding='utf-8') as f:
                texto = f.read()
        except (UnicodeDecodeError, OSError):
            continue
        for numero, nombre in hallazgos_de(texto):
            total += 1
            # No se imprime el dato: el registro del CI también es público.
            print(f'{ruta}:{numero}: algo con forma de {nombre}')
    if total:
        print(f'\n{total} hallazgo(s). Quita el dato, o si es un ejemplo inventado, suma el archivo a scripts/datos_permitidos.txt con su motivo.')
        return 1
    print('Revisión de datos: limpio.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
