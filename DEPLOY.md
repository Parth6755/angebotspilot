# Deploy to Google Cloud Run

## 1. Accounts (about 20 minutes)

1. Open <https://console.cloud.google.com>, start the free trial, create a project. Note the **project ID**.
2. Billing > Budgets & alerts: create a budget of 5 EUR with email alerts. An alert does not stop spending;
   the real cap is `max-instances 1` in step 4.
   After the 90 day trial, upgrade the billing account, otherwise the service stops.
3. Open <https://neon.com>, create a free project in the **Frankfurt** region, copy the connection string.
4. Optional: an API key for a language model (OpenAI, or Gemini in a project with billing). Set a spending limit there.

## 2. Install and log in

```powershell
winget install --id Google.CloudSDK -e
```

Open a new terminal, then:

```powershell
gcloud auth login
```

```powershell
gcloud config set project YOUR_PROJECT_ID
```

## 3. Enable services

```powershell
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com
```

```powershell
gcloud iam service-accounts create angebotspilot-run
```

In the console open Security > Secret Manager and create these secrets.

| Name | Value |
|---|---|
| `angebotspilot-database-url` | Neon connection string |
| `angebotspilot-llm-api-key` | your LLM key, only if you use one |

On each secret: Permissions > Grant access > `angebotspilot-run@YOUR_PROJECT_ID.iam.gserviceaccount.com` > role *Secret Manager Secret Accessor*.

## 4. Deploy, from the repository root

Without a language model:

```powershell
gcloud run deploy angebotspilot --source . --region europe-west1 --allow-unauthenticated --service-account angebotspilot-run@YOUR_PROJECT_ID.iam.gserviceaccount.com --cpu 2 --memory 1Gi --max-instances 1 --concurrency 20 --timeout 120 --cpu-boost --set-secrets DATABASE_URL=angebotspilot-database-url:latest
```

With a language model, use this instead:

```powershell
gcloud run deploy angebotspilot --source . --region europe-west1 --allow-unauthenticated --service-account angebotspilot-run@YOUR_PROJECT_ID.iam.gserviceaccount.com --cpu 2 --memory 1Gi --max-instances 1 --concurrency 20 --timeout 120 --cpu-boost --set-secrets DATABASE_URL=angebotspilot-database-url:latest,LLM_API_KEY=angebotspilot-llm-api-key:latest --set-env-vars LLM_MODEL=YOUR_MODEL
```

For Gemini add `,LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/` to `--set-env-vars`.

If Cloud Build lacks permissions in a new project, build locally, push to Artifact Registry and deploy with `--image`.

`infra/main.tf` describes the same service for Terraform. Use one way or the other, not both.

## 5. Check

Open `https://YOUR_URL/api/health`. Expected: `"storage":"postgres"`. Then run all six examples.

## Before you share the link

- Fill in the address in `frontend/src/pages/Legal.tsx` (`Imprint`) or remove the placeholders.
- Old container images count against free storage. Delete old versions in Artifact Registry now and then.
- The first request after a quiet period takes longer because the service scales to zero.
