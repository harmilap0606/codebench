# Azure VM deployment (phase 1)

Prerequisites: an Ubuntu VM with Docker Engine and the Compose plugin installed, a DNS A/AAAA record for `APP_DOMAIN` pointing to the VM, and inbound TCP ports 80 and 443 allowed. Copy this repository to the VM, including `deploy/aiven-ca.pem`.

1. Create the runtime files from the examples and edit them with real values locally on the VM:

   ```sh
   cp .env.azure.example .env.azure
   cp .env.mail.azure.example .env.mail.azure
   ```

   Set the public database URL, matching HTTPS origins, a random base64 encoded 32-byte `MAIL_OUTBOX_KEY`, domain, and SMTP app credentials. Keep the database CA mounted at `/run/secrets/aiven-ca.pem` as configured.

2. Build and start:

   ```sh
   mkdir -p data
   docker compose -f compose.azure.yaml up -d --build
   ```

3. Stop services:

   ```sh
   docker compose -f compose.azure.yaml down
   ```

4. View logs (all services or one service):

   ```sh
   docker compose -f compose.azure.yaml logs -f
   docker compose -f compose.azure.yaml logs -f web
   ```

5. Update after pulling the desired revision:

   ```sh
   docker compose -f compose.azure.yaml up -d --build
   ```

This phase deploys the web app and five database-backed workers. AI workers, Judge0, and the project runner are not included. No database migration is run during startup; apply schema changes through the project's separately managed database release process.
