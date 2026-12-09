# Azure Setup — numbered steps

**Do this first, before writing code.** The Subscription Owner does
steps 1–3. Everyone else is added in step 3 — nobody shares a password.

Prerequisites: one team member with an active **$100 Azure for Students**
subscription; a GitHub repo for the project; Azure CLI installed
(`az --version`) or use the Azure Portal / Cloud Shell.

> Region: pick **one** region for everything and write it here: ______
> Recommended: Central India or UAE North (nearest with Functions +
> Static Web Apps). Do not mix regions across resources.

## 1. Create the Resource Group

```bash
az login
az account show --query "{name:name, id:id}" -o table
# Confirm this is the $100 Azure for Students subscription. If not, switch:
# az account set --subscription "<subscription-id>"

az group create --name rg-serverless-invoice --location <region>
```

## 2. Set the $80 budget + alerts (do this NOW, before any resource)

Portal: **Cost Management + Billing → Budgets → Add**
- Name: `invoice-project-budget`
- Scope: the subscription (or the Resource Group once it exists)
- Amount: **$80**
- Alerts: **50%, 75%, 90%** — email to **all** team members.
- Verify: every member confirms they received the budget confirmation.

## 3. Add the team (IAM — no password sharing)

Portal: **Subscriptions → your subscription → Access control (IAM) →
Add role assignment**
- Role: **Contributor**
- Scope: the Resource Group `rg-serverless-invoice`
- Members: every teammate's Microsoft / university email.

Each teammate then checks they can see `rg-serverless-invoice` in the
Portal. If someone cannot see it, re-check the email spelling — do not
share the owner's login.

## 4. Create the Storage account (Queue + Blob + Table)

```bash
az storage account create \
  --name stinvoice<4-random-digits> \
  --resource-group rg-serverless-invoice \
  --location <region> \
  --sku Standard_LRS --kind StorageV2

STORAGE_CONN=$(az storage account show-connection-string \
  --name stinvoice<4-random-digits> \
  --resource-group rg-serverless-invoice -o tsv)

az storage queue create --name invoice-requests --connection-string "$STORAGE_CONN"
az storage container create --name invoices --public-access off --connection-string "$STORAGE_CONN"
az storage table create --name InvoiceJobs --connection-string "$STORAGE_CONN"
```

Note the storage account name — it must be globally unique and lowercase.

## 5. Create the Function App + Application Insights

```bash
az functionapp create \
  --resource-group rg-serverless-invoice \
  --consumption-plan-location <region> \
  --runtime python --runtime-version 3.11 \
  --functions-version 4 \
  --name func-invoice-pdf \
  --storage-account stinvoice<4-random-digits> \
  --app-insights appi-invoice-pdf
```

Then, in the Portal → Function App → **Configuration → Application
settings**, add:
- `AzureWebJobsStorage` = the storage connection string (set by the
  create command — verify it exists, do not paste it into chat/Git)
- `INVOICE_CONTAINER` = `invoices`
- `INVOICE_QUEUE` = `invoice-requests`
- `INVOICE_TABLE` = `InvoiceJobs`
- `SAS_EXPIRY_MINUTES` = `15`

## 6. Create the Static Web App (frontend)

Portal: **Create a resource → Static Web App**
- Name: `swa-invoice-generator`, Resource Group: `rg-serverless-invoice`
- Plan: **Free**
- Source: GitHub — select the project repo, branch `main`,
  app location `frontend`, output location `dist`.
- This creates the GitHub Actions workflow for the frontend automatically.

## 7. GitHub Actions for the Functions

In the repo, add `.github/workflows/deploy-functions.yml`:
- Trigger: push to `main`, paths `functions/**`.
- Steps: checkout → setup Python 3.11 → `pip install -r requirements.txt`
  → Azure Functions Action deploy to `func-invoice-pdf`, using the
  publish profile stored as a GitHub secret (`AZURE_FUNCTIONAPP_PUBLISH_PROFILE`).
- Get the publish profile from: Portal → Function App → **Get publish
  profile** → paste it into GitHub → Settings → Secrets → Actions.
  Never commit the publish profile to the repo.

## 8. Verify the setup (before writing app code)

- [ ] `az group show -n rg-serverless-invoice` succeeds for every member.
- [ ] Budget $80 exists, alerts at 50/75/90%, all members emailed.
- [ ] Queue `invoice-requests`, container `invoices` (private), table
      `InvoiceJobs` all exist.
- [ ] Function App is running; Application Insights shows the Function
      App in Live Metrics.
- [ ] Static Web App shows a placeholder / deployed page.
- [ ] A push to `main` triggers both workflows and both go green.

## 9. Local development (no Azure spend while coding)

```bash
# Storage emulator
npm i -g azurite   # or: docker run -p 10000:10000 -p 10001:10001 -p 10002:10002 mcr.microsoft.com/azure-storage/azurite
azurite --silent --location ./azurite-data &

# Functions
cd functions && func start

# Frontend (separate terminal)
cd frontend && npm install && npm run dev
```

`local.settings.json` holds the Azurite connection string locally.
**Never commit `local.settings.json`.**

## 10. Cleanup

When the project is over (or a test resource is no longer needed):
```bash
az group delete --name rg-serverless-invoice --yes --no-wait
```
One command deletes everything — that is why the single Resource Group
matters. Do not delete it before the defence.
