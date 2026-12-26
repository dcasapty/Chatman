"""Pruebas de la ficha: se arma sobre un repositorio inventado en una carpeta temporal.

    python3 -m unittest discover -s cliente -p 'test_*.py'
"""
import json
import os
import tempfile
import subprocess
import unittest

import ficha_chatman as fc

HERRAMIENTAS = '''
from .registro import herramienta


class Herramientas:
    @herramienta(
        nombre='buscar_cosas',
        descripcion='Busca cosas por nombre '
                    'o por código.',
        parametros={'q': {'type': 'string'}, 'limite': {'type': 'integer'}},
        nivel='lectura', categoria='ventas', agentes=True,
    )
    def _h_buscar_cosas(self, q, limite=10):
        return []

    @herramienta('crear_cosa', 'Crea una cosa.', nivel='construccion')
    def _h_crear_cosa(self):
        return 1

    @herramienta(nombre=NOMBRE_QUE_NO_ES_LITERAL, descripcion='No se puede leer sin ejecutar.')
    def _h_rara(self):
        return None

    def no_es_herramienta(self):
        return None
'''


def escribir(raiz, ruta, contenido):
    completa = os.path.join(raiz, ruta)
    os.makedirs(os.path.dirname(completa), exist_ok=True)
    with open(completa, 'w', encoding='utf-8', newline='') as f:
        f.write(contenido)


def repo_de_prueba(raiz, cuerpo_extra=''):
    escribir(raiz, 'addons/mod_zeta/__manifest__.py',
             "{'name': 'Zeta — Base', 'version': '19.0.1.2.0', 'depends': ['sale', 'base']}\n")
    escribir(raiz, 'addons/mod_zeta/models/herramientas.py', HERRAMIENTAS + cuerpo_extra)
    escribir(raiz, 'addons/mod_zeta/tests/test_algo.py', 'def test():\n    assert True\n')
    escribir(raiz, 'addons/mod_zeta/migrations/19.0.1.2.0/post-migrate.py', 'def migrate(cr, v):\n    pass\n')
    escribir(raiz, 'addons/mod_zeta/__pycache__/basura.pyc', 'x')
    escribir(raiz, 'addons/no_es_modulo/leeme.txt', 'sin manifiesto')
    escribir(raiz, 'edge/package.json', '{"name": "borde", "version": "1.4.0"}')
    escribir(raiz, 'edge/src/index.ts', 'export default {};\n')
    escribir(raiz, 'edge/node_modules/lib/index.js', 'no cuenta')
    return raiz


class TestFicha(unittest.TestCase):
    def setUp(self):
        self.carpeta = tempfile.TemporaryDirectory()
        self.addCleanup(self.carpeta.cleanup)
        self.repo = repo_de_prueba(self.carpeta.name)

    def test_modulos_con_su_manifiesto_y_sus_cuentas(self):
        ficha = fc.armar_ficha('zeta', self.repo)
        self.assertEqual(ficha['ficha_version'], 1)
        self.assertEqual([m['nombre'] for m in ficha['modulos']], ['mod_zeta'])
        modulo = ficha['modulos'][0]
        self.assertEqual(modulo['version'], '19.0.1.2.0')
        self.assertEqual(modulo['titulo'], 'Zeta — Base')
        self.assertEqual(modulo['depende'], ['base', 'sale'])
        self.assertEqual((modulo['n_pruebas'], modulo['n_migraciones']), (1, 1))
        self.assertNotIn('__pycache__/basura.pyc', modulo['archivos'])
        self.assertEqual(modulo['n_archivos'], len(modulo['archivos']))

    def test_herramientas_leidas_del_decorador_sin_ejecutar_nada(self):
        herramientas = {h['nombre']: h for h in fc.armar_ficha('zeta', self.repo)['herramientas']}
        self.assertEqual(sorted(herramientas), ['buscar_cosas', 'crear_cosa'])
        buscar = herramientas['buscar_cosas']
        self.assertEqual(buscar['descripcion'], 'Busca cosas por nombre o por código.')
        self.assertEqual((buscar['nivel'], buscar['categoria'], buscar['agentes']), ('lectura', 'ventas', True))
        self.assertEqual(buscar['parametros'], ['limite', 'q'])
        self.assertEqual(buscar['modulo'], 'mod_zeta')
        crear = herramientas['crear_cosa']
        self.assertEqual((crear['descripcion'], crear['nivel'], crear['categoria']), ('Crea una cosa.', 'construccion', 'general'))

    def test_componentes_sin_node_modules(self):
        componentes = fc.armar_ficha('zeta', self.repo)['componentes']
        self.assertEqual([c['nombre'] for c in componentes], ['edge'])
        self.assertEqual(componentes[0]['version'], '1.4.0')
        self.assertEqual(sorted(componentes[0]['archivos']), ['package.json', 'src/index.ts'])

    def test_la_huella_cambia_solo_si_cambia_el_contenido(self):
        antes = fc.armar_ficha('zeta', self.repo)
        otra = tempfile.TemporaryDirectory()
        self.addCleanup(otra.cleanup)
        igual = fc.armar_ficha('zeta', repo_de_prueba(otra.name))
        self.assertEqual(antes['modulos'][0]['huella'], igual['modulos'][0]['huella'])
        self.assertEqual(antes['herramientas'], igual['herramientas'])

        # Fines de línea de Windows y espacios al final: el mismo archivo.
        escribir(otra.name, 'addons/mod_zeta/tests/test_algo.py', 'def test():  \r\n    assert True\r\n')
        self.assertEqual(antes['modulos'][0]['huella'], fc.armar_ficha('zeta', otra.name)['modulos'][0]['huella'])

        # Cambia el cuerpo de una herramienta: cambia su huella y la del módulo, no la de la otra herramienta.
        escribir(otra.name, 'addons/mod_zeta/models/herramientas.py', HERRAMIENTAS.replace('return 1', 'return 2'))
        despues = fc.armar_ficha('zeta', otra.name)
        self.assertNotEqual(antes['modulos'][0]['huella'], despues['modulos'][0]['huella'])
        por_nombre = lambda f: {h['nombre']: h['huella'] for h in f['herramientas']}  # noqa: E731
        self.assertNotEqual(por_nombre(antes)['crear_cosa'], por_nombre(despues)['crear_cosa'])
        self.assertEqual(por_nombre(antes)['buscar_cosas'], por_nombre(despues)['buscar_cosas'])

    def test_un_archivo_con_error_de_sintaxis_no_tumba_la_ficha(self):
        escribir(self.repo, 'addons/mod_zeta/models/roto.py', 'def (:\n')
        self.assertEqual(len(fc.armar_ficha('zeta', self.repo)['herramientas']), 2)

    def test_la_ficha_no_lleva_el_contenido_de_ningun_archivo(self):
        escribir(self.repo, 'addons/mod_zeta/data/secreto.txt', 'ESTO-NO-DEBE-SALIR-DEL-REPOSITORIO')
        self.assertNotIn('ESTO-NO-DEBE-SALIR', json.dumps(fc.armar_ficha('zeta', self.repo)))

    def test_guarda_en_archivo_y_no_envia_sin_llave(self):
        salida = os.path.join(self.carpeta.name, 'ficha.json')
        self.assertEqual(fc.main(['--sistema', 'zeta', '--repo', self.repo, '--salida', salida]), 0)
        with open(salida, encoding='utf-8') as f:
            self.assertEqual(json.load(f)['sistema'], 'zeta')
        os.environ.pop('CHATMAN_LLAVE', None)
        self.assertEqual(fc.main(['--sistema', 'zeta', '--repo', self.repo, '--enviar', 'https://chatman.invalid/ingesta']), 2)


class Contexto(unittest.TestCase):
    DOC = """# Contexto

Intro general.

## Reglas que salen de todo esto

""" + ("1. Nunca desplegar sin mirar la base. " * 12) + """

## Incidentes

Dos líneas de introducción.

### 1. 2026-01-02 · El arranque falló tras actualizar

Qué pasó y cómo se arregló.

```
## esto es un registro, no un título
### tampoco
```

### 2. 2026-01-05 · Texto muy largo

""" + ("x" * 9000) + "\n"

    def test_parte_por_titulos_sin_confundir_el_codigo(self):
        lista = fc.partir_contexto(self.DOC)
        self.assertEqual([i['titulo'] for i in lista], [
            'Reglas que salen de todo esto', '1. 2026-01-02 · El arranque falló tras actualizar', '2. 2026-01-05 · Texto muy largo'])
        self.assertEqual(lista[1]['seccion'], 'Incidentes')
        self.assertIn('## esto es un registro', lista[1]['texto'])

    def test_lo_largo_se_recorta_y_se_marca(self):
        lista = fc.partir_contexto(self.DOC)
        self.assertFalse(lista[1]['cortado'])
        self.assertTrue(lista[2]['cortado'])
        self.assertEqual(len(lista[2]['texto']), fc.MAX_TEXTO_DE_INCIDENTE)

    def test_sin_documento_no_hay_contexto(self):
        with tempfile.TemporaryDirectory() as repo:
            self.assertIsNone(fc.armar_contexto('zeta', repo))
            os.makedirs(os.path.join(repo, 'docs'))
            with open(os.path.join(repo, fc.DOCUMENTO_DE_CONTEXTO), 'w', encoding='utf-8') as f:
                f.write(self.DOC)
            contexto = fc.armar_contexto('zeta', repo)
            self.assertEqual(contexto['contexto_version'], 1)
            self.assertEqual(len(contexto['incidentes']), 3)


class NoEsOdoo(unittest.TestCase):
    """Un repositorio sin ``addons/``: sus módulos son sus carpetas de código y sus herramientas salen de JavaScript."""

    def ficha(self, repo):
        escribir(repo, 'tareas-tools.mjs', "const LARGA = 'Dice cómo va\\'.';\nexport const TOOLS = [\n"
                 "  { name: 'ver_tareas', description: 'Las tareas de hoy.', inputSchema: { type: 'object' } },\n"
                 "  { name: 'ver_estado', descripcion: LARGA, soloLectura: true, ejecutar: () => 1 },\n"
                 "  { name: 'etiqueta', color: 'azul' },\n  { name: 'sin_uso', description: 'No se puede llamar.' },\n];\n")
        escribir(repo, 'nube/worker/index.js', 'export default {};\n')
        escribir(repo, 'nube/tests/algo.test.mjs', "const x = { name: 'de_mentira', description: 'De prueba.', inputSchema: {} };\n")
        escribir(repo, 'src/panel.js', 'export const a = 1;\n')
        escribir(repo, 'notas/30-Clientes/persona inventada.md', '# privado\n')
        return fc.armar_ficha('zeta', repo)

    def test_sus_carpetas_son_modulos_y_se_leen_sus_herramientas(self):
        with tempfile.TemporaryDirectory() as repo:
            ficha = self.ficha(repo)
            self.assertEqual(ficha['molde'], 'otro')
            self.assertEqual([m['nombre'] for m in ficha['modulos']], ['nube.tests', 'nube.worker', 'raiz', 'src'])
            self.assertEqual({m['nombre']: m['n_pruebas'] for m in ficha['modulos']}['nube.tests'], 1)
            self.assertEqual([(h['nombre'], h['descripcion'], h['nivel']) for h in ficha['herramientas']],
                             [('ver_estado', "Dice cómo va'.", 'lectura'), ('ver_tareas', 'Las tareas de hoy.', 'sin_decir')])

    def test_no_viajan_nombres_de_notas_ni_de_clientes(self):
        with tempfile.TemporaryDirectory() as repo:
            self.assertNotIn('inventada', json.dumps(self.ficha(repo), ensure_ascii=False))

    def test_una_tienda_de_odoo_sigue_igual(self):
        with tempfile.TemporaryDirectory() as repo:
            ficha = fc.armar_ficha('alfa', repo_de_prueba(repo))
            self.assertEqual(ficha['molde'], 'odoo')
            self.assertEqual([m['nombre'] for m in ficha['modulos']], ['mod_zeta'])


class Commits(unittest.TestCase):
    def test_manda_los_commits_recientes_sin_mensaje_ni_autor(self):
        with tempfile.TemporaryDirectory() as repo:
            git = ['git', '-C', repo, '-c', 'user.name=Prueba', '-c', 'user.email=prueba' + '@' + 'zeta.example', '-c', 'commit.gpgsign=false']
            subprocess.run([*git, 'init', '-q'], check=True)
            for n in range(3):
                subprocess.run([*git, 'commit', '-q', '--allow-empty', '-m', f'mensaje privado {n}'], check=True)
            commits = fc.leer_commits(repo)
            self.assertEqual(len(commits), 3)
            self.assertEqual(sorted(commits[0]), ['fecha', 'sha'])
            self.assertTrue(all(len(c['sha']) == 40 for c in commits))
            self.assertNotIn('privado', str(commits))

    def test_sin_git_no_falla(self):
        with tempfile.TemporaryDirectory() as carpeta:
            self.assertEqual(fc.leer_commits(carpeta), [])


if __name__ == '__main__':
    unittest.main()
