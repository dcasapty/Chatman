# Encender Chatman, paso a paso

Sin terminal: todo se hace en el navegador. **Las claves se pegan solo donde dice aquí, nunca en un chat.** Si algo se
complica en una pantalla, se le puede pedir ayuda a Claude en Chrome.

## Parte 1. Lo mínimo para que exista

### 1. Una clave de Cloudflare para desplegar

En Cloudflare: tu perfil (arriba a la derecha) › **API Tokens** › **Create Token** › **Create Custom Token**.

- Nombre: `Desplegar Chatman`.
- Si la pantalla muestra *Policies*: **Start from scratch › Start with an Account policy**.
- Permisos, los tres de tipo **Account** y con **Edit**: `Workers Scripts`, `D1`, `Workers R2 Storage`.
- *Account Resources*: solo tu cuenta.

La clave se muestra **una sola vez**: déjala en esa pestaña y pasa al paso 2. El número de la cuenta (*Account ID*) sale
en **Workers & Pages**, a la derecha.

### 2. Guardar tres secretos en GitHub

En el repositorio **Chatman**: **Settings › Environments › Produccion › Add environment secret**. (Si el entorno no
existe: *New environment*, con ese nombre exacto.)

| Nombre | Qué va |
|---|---|
| `CLOUDFLARE_API_TOKEN` | La clave del paso 1 |
| `CLOUDFLARE_ACCOUNT_ID` | El número de la cuenta |
| `CLAVE_PANEL` | Una clave larga inventada por ti (16 letras o más). Es con la que entras al panel; guárdala en tu gestor de claves |

El repositorio es público, pero los secretos no: GitHub no se los enseña a nadie, ni a ti otra vez.

### 3. Revisar y desplegar

**Actions › Desplegar Chatman › Run workflow.**

1. Primero con **revisar**: corre las pruebas y dice qué falta. No cambia nada.
2. Cuando salga en verde, otra vez con **desplegar**.

Al terminar, el resumen de la corrida trae la dirección de Chatman. Ábrela y entra con tu `CLAVE_PANEL`.

## Parte 2. Conectar cada sistema

Se repite en D'CASA, Baby Caleb y MidaPTY.

1. En Chatman: **Ajustes › Sistemas**, abre el sistema y crea su llave de fichas. Se muestra una sola vez.
2. En el repositorio de ese sistema: **Settings › Secrets and variables › Actions**.
   - En **Secrets**: `CHATMAN_LLAVE`, con esa llave.
   - En **Variables**: `CHATMAN_URL`, con la dirección de Chatman, sin barra al final.
3. Unir el pull request «Chatman» de ese repositorio.
4. **Actions › Ficha para Chatman › Run workflow**. En un minuto el sistema aparece en Inicio con sus números.

Sin `CHATMAN_URL` ese flujo está apagado: se puede unir antes sin que pase nada.

## Parte 3. Conectar los agentes

1. En Chatman: **Agentes › Nuevo**. Uno por asistente, con su sistema y su oficio (programa, opera o solo lee).
2. En la cuenta de Claude de ese sistema: **Ajustes › Conectores › Agregar conector personalizado**, y pegar la dirección
   de Chatman con `/mcp` al final.
3. Se abre Chatman: entras, eliges con qué agente entra y apruebas.
4. Para probar, pídele: «usa Chatman y dime mis pendientes».

Un asistente que no sea Claude entra con la llave que muestra el panel al crearlo.

## Parte 4. Opcional, cuando quieras

Todos son secretos del entorno **Produccion** de Chatman (el mismo lugar del paso 2). Después de ponerlos se vuelve a correr **desplegar**.

- **Entrar con Google:** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` y `DUENO_CORREO` (tu correo de Google). Se sacan en
  Google Cloud › Credenciales › ID de cliente de OAuth, tipo aplicación web, con la dirección de vuelta
  `https://<chatman>/entrar/google/vuelta`.
- **Avisos al teléfono:** `TELEGRAM_TOKEN` y `TELEGRAM_CHAT_ID` (cómo se sacan: `DESPLIEGUE.md`).
- **Leer los repositorios (recomendada):** `LLAVE_GITHUB`. En GitHub: *Settings › Developer settings › Personal access
  tokens › Fine-grained tokens › Generate new token*. En *Repository access* deja **Public repositories** y no marques
  ningún permiso. Sin ella, el **Historial** no se llena y la bitácora de Versiones puede quedarse sin leer.
  Con ella se carga sola, un pedazo cada hora, y la pantalla Historial dice por dónde va.
- **Dirección propia:** en **Variables**, `CHATMAN_DOMINIO` (por ejemplo `chatman.tudominio.com`). El dominio tiene que
  estar en esa cuenta de Cloudflare, y la clave del paso 1 necesita además los permisos de zona `Workers Routes: Edit` y
  `Zone: Read`. **Conviene decidirla antes de conectar agentes**: al cambiar la dirección hay que conectarlos de nuevo.

## Si algo sale mal

| Lo que ves | Qué es |
|---|---|
| «Cloudflare rechazó la clave para …» | A la clave le falta ese permiso, o el número de cuenta es de otra |
| «La cuenta no tiene dirección workers.dev» | Abre **Workers & Pages** una vez en Cloudflare |
| «Chatman ya está desplegado pero la base no aparece» | Se detuvo a propósito para no crear una vacía. No lo fuerces: pregúntale a Claude |
| La ficha contesta 401 | `CHATMAN_LLAVE` no es la de ese sistema, o el sistema no existe en Chatman. Crea otra llave en Sistemas y cámbiala |
| La ficha contesta 404 o no conecta | `CHATMAN_URL` está mal escrita |
| No recuerdas la `CLAVE_PANEL` | Cambia el secreto en GitHub y vuelve a **desplegar** |
