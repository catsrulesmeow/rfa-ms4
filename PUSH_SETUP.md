# Activar notificaciones push sin Firebase Blaze

Este proyecto usa un workflow programado de GitHub Actions para revisar Firestore y mandar Web Push. No usa Cloud Functions. Como GitHub limita los schedules a una ejecución cada cinco minutos y puede retrasarlos con mucha carga, las notificaciones no son instantáneas ni tienen garantía de entrega inmediata. El runner estándar no tiene costo en este repositorio público.

## 1. Generar claves VAPID

En tu computadora abre una terminal y ejecuta:

```sh
npx web-push generate-vapid-keys
```

Conserva ambas claves. La pública va en `index.html` (`PUSH_VAPID_PUBLIC_KEY`) y también en los secretos de Actions como `VAPID_PUBLIC_KEY`. La privada solo va como secreto `VAPID_PRIVATE_KEY` en GitHub. Nunca la pegues en el código, un issue o un commit.

## 2. Crear una cuenta de servicio para Firestore

1. Abre [Cuentas de servicio en Google Cloud](https://console.cloud.google.com/iam-admin/serviceaccounts?project=rfamessenger-f30ee) e inicia sesión con acceso al proyecto `rfamessenger-f30ee`.
2. Crea una cuenta llamada `aurora-push-worker`.
3. Asígnale el rol **Cloud Datastore User** (`roles/datastore.user`). Ese rol permite leer y escribir los datos de Firestore; el worker necesita leer chats y guardar su cursor. Crea una cuenta dedicada y protege la clave.
4. En la cuenta creada, ve a **Keys > Add key > Create new key > JSON** y descarga el archivo.
5. No subas ni compartas el JSON. En GitHub, abre el repositorio > **Settings > Secrets and variables > Actions > New repository secret**. Crea el secreto `FIREBASE_SERVICE_ACCOUNT_JSON` y pega el contenido completo del archivo JSON.

## 3. Guardar las claves VAPID en GitHub

En **Settings > Secrets and variables > Actions**, crea estos secretos:

- `VAPID_PUBLIC_KEY`: clave pública VAPID.
- `VAPID_PRIVATE_KEY`: clave privada VAPID.

El asunto VAPID es opcional; puedes crear la variable `VAPID_SUBJECT` con un contacto tipo `mailto:tu-correo@ejemplo.com`.

## 4. Permitir registrar la suscripción

En las reglas actuales de Firestore, agrega esta regla dentro de `match /databases/{database}/documents`. Conserva el resto de tus reglas y no las reemplaces por este fragmento:

```text
match /users/{userId}/pushSubscriptions/{subscriptionId} {
  allow read, write: if request.auth != null && request.auth.uid == userId;
}
```

La cuenta también guarda `notificationSettings` en el propio documento del usuario, así que las reglas existentes deben permitir que un usuario actualice ese documento.

## 5. Publicar y activar

1. Publica los cambios de `index.html`, `service-worker.js`, `.github/workflows/push-notifications.yml` y `push-worker/` en la rama predeterminada del repositorio.
2. En GitHub, abre **Actions** y habilita los workflows si el repositorio los tiene desactivados.
3. Ejecuta **Aurora background push > Run workflow** una vez. La primera ejecución inicializa el cursor y no enviará mensajes antiguos.
4. Actualiza Aurora, inicia sesión y activa las notificaciones de grupo o privadas. Cada dispositivo debe aceptar el permiso.

En iPhone/iPad se requiere iOS/iPadOS 16.4 o posterior y abrir Aurora desde un icono agregado a la pantalla de inicio. En Chrome de escritorio/Android, abre el sitio HTTPS y concede permiso. En iPhone, Chrome permite agregar sitios a Inicio; el sistema iOS debe abrir Aurora como app web para que Web Push esté disponible.

GitHub desactiva los workflows programados de repositorios públicos después de 60 días sin actividad. Revisa de vez en cuando la pestaña **Actions** para confirmar que el schedule sigue activo.
