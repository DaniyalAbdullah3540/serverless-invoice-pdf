# Azure Cloud — Final Guide (For the Team Member)

> **This is the final guide.** The old `azure-setup.md` file is deleted.
> Follow only this file. Do every step in order. Do not skip any step.
> When a step is done, tick its checkbox `☐`.

**Project:** Automated Serverless Invoice & PDF Generation
**Repo:** https://github.com/DaniyalAbdullah3540/serverless-invoice-pdf
**Frontend (live now, demo mode):** https://serverless-invoice-pdf.vercel.app

---

## 0. What is your work?

First understand what is already done and what you have to do:

| Thing | Status |
|-------|--------|
| Frontend code (React) | ✅ Done, live on Vercel (demo mode) |
| Backend code (Python Azure Functions) | ✅ Ready in the repo `functions/` folder |
| **Azure cloud setup** | ❌ **This is your work** — this guide will complete it |
| Connect frontend to backend | ❌ After Azure is ready, in Step 10 |

You do **not** have to write any code. You only have to create the Azure
resources, deploy the backend, connect the frontend, test it, and send a
report to Daniyal (Step 13).

### 3 golden rules — never break these

1. **Do not share your password.** Give group members access with IAM in
   Step 3. Never give your Azure login to anyone.
2. **Do not put secrets in GitHub code or in chat.** Connection string,
   publish profile, deployment token — these go only in GitHub Secrets or
   Azure settings, never in code.
3. **Budget first, everything else later.** Do not create any resource
   before the $80 budget in Step 2, or the $100 credit can finish.

### Use these exact names

If you change a name, the code and workflow will break. Only the storage
account needs 4 numbers at the end (explained in Step 4).

| Thing | Name |
|-------|------|
| Resource Group | `rg-serverless-invoice` |
| Region | `Central India` (if not available, `UAE North`) — **use the same region for all resources** |
| Storage Account | `stinvoice` + 4 numbers, for example `stinvoice4821` |
| Queue | `invoice-requests` |
| Blob Container | `invoices` (Private) |
| Table | `InvoiceJobs` |
| Function App | `func-invoice-pdf` |
| Application Insights | `appi-invoice-pdf` |
| Static Web App | `swa-invoice-generator` |

---

## Step 1 — Create the Resource Group

A Resource Group is like a box. All Azure things of this project will
stay inside it. This makes cost tracking and final deletion easy.

1. Log in at https://portal.azure.com (use the account that has the
   **$100 Azure for Students** credit).
2. In the top search bar, type **Resource groups** and open it.
3. Click **Create**.
4. Subscription: select your Azure for Students subscription.
5. Resource group name: `rg-serverless-invoice`
6. Region: `Central India`
7. Click **Review + create** → **Create**.

☐ Resource Group is created.

---

## Step 2 — Set the $80 budget and alerts (must do)

This is a requirement in the guidelines. Do not go forward without it.

1. In the portal search, open **Cost Management**.
2. On the left side, click **Budgets** → **Add**.
3. Scope: your subscription (or the Resource Group `rg-serverless-invoice`).
4. Name: `invoice-project-budget`
5. Amount: **80** (USD).
6. In alert conditions, make 3 alerts: **50%**, **75%**, **90%**.
7. In every alert, add the **emails of all group members**.
8. Click **Create**.

☐ Budget is created, all members got the email.
☐ Take a screenshot of the budget screen (needed in the defence).

---

## Step 3 — Give access to group members

1. Open **Resource groups** → `rg-serverless-invoice`.
2. On the left side, click **Access control (IAM)** → **Add** →
   **Add role assignment**.
3. Select role **Contributor** → **Next**.
4. In **Select members**, add the emails of Daniyal and the other group
   members → **Review + assign**.

☐ Every member can see `rg-serverless-invoice` in their Azure portal.
(If not, check the spelling of the email.)

---

## Step 4 — Create the Storage Account (Queue + Blob + Table)

All backend data will stay here: requests in the queue, PDF files in
blob, and the status of every invoice in the table.

1. Portal search: **Storage accounts** → **Create**.
2. Resource Group: `rg-serverless-invoice`
3. Storage account name: write `stinvoice` and add any 4 numbers, for
   example `stinvoice4821`. The name can have only small letters and
   numbers, and it must be unique in the whole world. If you see
   "name taken", change the numbers.
4. Region: the same region you selected in Step 1.
5. Performance: **Standard**, Redundancy:
   **Locally-redundant storage (LRS)**.
6. Click **Review + create** → **Create**. It will take 1–2 minutes.

Now create 3 things inside this storage account. Open the storage account:

7. Left side **Queues** → **+ Queue** → name: `invoice-requests` → OK.
8. Left side **Containers** → **+ Container** → name: `invoices`,
   Public access level: **Private (no anonymous access)** → Create.
   ⚠️ Keep it Private. If you make it public, you will lose security marks.
9. Left side **Tables** → **+ Table** → name: `InvoiceJobs` → OK.

☐ Storage account is created. Note the name: `stinvoice________`
☐ Queue, Container (Private), and Table — all 3 are created.

---

## Step 5 — Create the Function App (backend will run here)

1. Portal search: **Function App** → **Create**.
2. Hosting plan: select **Consumption** (this is the cheap/serverless
   plan. Do not take the App Service plan).
3. Resource Group: `rg-serverless-invoice`
4. Function App name: `func-invoice-pdf`
   (If the name is taken, add 4 numbers after `func-invoice-pdf-` and
   **tell Daniyal at once**, because the name will need updating in a
   few places.)
5. Runtime stack: **Python**, Version: **3.11**
6. Region: the same region as before.
7. Operating System: **Linux**.
8. Storage account: select the one from Step 4.
9. In the **Monitoring** tab, **Enable Application Insights** and name
   it `appi-invoice-pdf`. (This is for the defence demo logs.)
10. Click **Review + create** → **Create**.

☐ Function App is created. Its URL will be:
`https://func-invoice-pdf.azurewebsites.net`

---

## Step 6 — Check the Function App settings

1. Open the Function App → left side **Settings** →
   **Environment variables** (in some portals it is called
   **Configuration**).
2. These settings must be there. If any setting is missing, click
   **Add** and add it. Then click **Apply / Save** at the top:

| Setting name | Value |
|--------------|-------|
| `AzureWebJobsStorage` | It should already be there (the storage connection string). **Do not send it to anyone. Do not put it in Git.** |
| `FUNCTIONS_WORKER_RUNTIME` | `python` |
| `INVOICE_QUEUE` | `invoice-requests` |
| `INVOICE_CONTAINER` | `invoices` |
| `INVOICE_TABLE` | `InvoiceJobs` |
| `SAS_EXPIRY_MINUTES` | `15` |

☐ All settings are saved.

---

## Step 7 — Deploy the backend (with GitHub Actions)

The CI/CD marks are for this, so use this method. The workflow files
have to be added in GitHub by hand.

### 7a. Create the workflow file

1. Open the repo: https://github.com/DaniyalAbdullah3540/serverless-invoice-pdf
2. Click **Add file** → **Create new file**.
3. In the file name box, write exactly:
   `.github/workflows/deploy-functions.yml`
   (When you type the slashes, the folders will be created automatically.)
4. Copy the full YAML from **Appendix A** below and paste it.
5. Click **Commit changes**.

### 7b. Add the secret

1. Azure Portal → Function App → at the top, **Get publish profile**.
   A file will download. Open the file and copy all the text inside it.
   ⚠️ This is a secret. Do not send it in chat. Only paste it in the
   next step.
2. GitHub repo → **Settings** → **Secrets and variables** → **Actions**
   → **New repository secret**.
3. Name: `AZURE_FUNCTIONAPP_PUBLISH_PROFILE`
4. Paste the copied text in the Secret box → **Add secret**.

### 7c. Run the deploy

1. GitHub repo → **Actions** tab → **Deploy functions to Azure Functions**
   → **Run workflow** → **Run workflow**.
2. Wait 2–4 minutes. A green tick ✅ means the deploy is done.
3. If you see a red cross ❌, open it and read the error. Then check the
   "Common problems" table at the end of this guide. If it still does
   not work, send a screenshot of the error to Daniyal (hide any secret
   part).

☐ Workflow is green, backend is deployed.

> **Backup method** (only if Actions fails again and again): install the
> Azure Functions extension in VS Code, right-click the `functions/`
> folder → **Deploy to Function App** → select `func-invoice-pdf`.
> But try the Actions method first.

---

## Step 8 — Test the backend

This test is a must after deploy. Open a terminal on your computer and
run this command (PowerShell on Windows, Terminal on Mac/Linux):

```bash
curl -X POST https://func-invoice-pdf.azurewebsites.net/api/invoices ^
  -H "Content-Type: application/json" ^
  -d "{\"seller\":{\"name\":\"Example Store, Lahore\",\"email\":\"hello@example.com\"},\"buyer\":{\"name\":\"Ali Raza\",\"email\":\"ali@example.com\"},\"invoiceDate\":\"2026-12-12\",\"dueDate\":\"2026-12-26\",\"currency\":\"PKR\",\"items\":[{\"description\":\"Logo design\",\"qty\":1,\"rate\":15000}],\"taxPercent\":0,\"discount\":0,\"notes\":\"Test invoice\"}"
```

(On Mac/Linux, use `\` instead of `^`, and use simple `"` instead of `\"`
inside.)

A correct answer will look like this:

```json
{"invoiceId": "INV-20261212-0001", "status": "queued", "statusUrl": "/api/invoices/INV-20261212-0001/status"}
```

Then open this in your browser (use your own invoiceId):
`https://func-invoice-pdf.azurewebsites.net/api/invoices/INV-20261212-0001/status`

First you will see `queued` or `processing`. After a few seconds you
will see `ready` and a `downloadUrl`. Open that link — the PDF should
download.

☐ POST gave `202` and an invoiceId.
☐ Status became `ready` and the PDF downloaded.
☐ In Azure Portal, the PDF file is visible inside Container `invoices`.
☐ In Table `InvoiceJobs`, this invoice status is `ready`.

---

## Step 9 — Set CORS (let the frontend talk to the backend)

If you skip this, the browser will give an error when you submit from
the website.

1. Function App → **API** → **CORS**.
2. In **Allowed origins**, add these two, one by one:
   - `https://serverless-invoice-pdf.vercel.app`
   - `http://localhost:5173`
3. If `*` is in the list, **delete** it.
4. Click **Save**.

☐ CORS is saved.

---

## Step 10 — Connect the frontend

Now tell the frontend where the real backend is. Do this in two places:

### 10a. The Vercel site (live now)

Daniyal will do this (Vercel is on his account). You only send him the
Function App URL: `https://func-invoice-pdf.azurewebsites.net`
He will add the `VITE_API_BASE_URL` setting in Vercel and deploy again.

### 10b. Azure Static Web App (the real frontend for the defence)

1. Portal search: **Static Web Apps** → **Create**.
2. Resource Group: `rg-serverless-invoice`, Name:
   `swa-invoice-generator`, Plan: **Free**, Region: any near region.
3. Deployment source: **GitHub** → connect your account → repo
   `serverless-invoice-pdf`, branch `main`.
4. Build details: App location: `frontend`, Output location: `dist`.
5. Click **Review + create** → **Create**.
6. Azure will create a workflow file and a secret in GitHub by itself.
   Then go to GitHub repo → **Settings** → **Secrets and variables** →
   **Actions** → **Variables** tab → **New repository variable**:
   Name: `VITE_API_BASE_URL`,
   Value: `https://func-invoice-pdf.azurewebsites.net`
   (Do not add a slash `/` at the end. Do not write `/api`.)
7. If Azure did not create the workflow file, create
   `.github/workflows/deploy-frontend.yml` yourself with the YAML in
   **Appendix B**. Take the token from **Manage deployment token** in
   the Static Web App and add it as GitHub secret
   `AZURE_STATIC_WEB_APPS_API_TOKEN`.
8. Open the Static Web App URL (it will look like
   `https://swa-invoice-generator.<region>.azurestaticapps.net` — the
   real URL is written in the portal). Submit an invoice and test it.

☐ Invoice submitted from the Azure site, Queued → Processing → Ready
happened, and the PDF downloaded. **This is the real demo.**

---

## Step 11 — Check Application Insights (defence demo)

1. In the portal, open **Application Insights** → `appi-invoice-pdf`.
2. Open **Live Metrics**. Then, in another tab, submit an invoice from
   the website.
3. You should see the request and function execution in Live Metrics.
4. In **Logs / Traces**, search `InvoiceSubmitted` and `PdfGenerated`.
   You should find both.

☐ Activity is visible in Live Metrics.
☐ Screenshot taken (to show in the defence).

---

## Step 12 — Check the cost

1. Open **Cost Management** → **Cost analysis**.
2. See the cost till now — it should be less than $1.
3. Take a screenshot.

☐ Cost checked, screenshot taken.

---

## Step 13 — Send the report to Daniyal (work complete)

Send all of this, then your work is complete:

- ☐ The region you selected
- ☐ Full storage account name
- ☐ Function App URL
- ☐ Azure Static Web App URL
- ☐ Test invoice invoiceId and the downloaded PDF
- ☐ Budget screenshot
- ☐ Application Insights / Live Metrics screenshot
- ☐ Cost analysis screenshot

⚠️ **Never send these:** connection string, publish profile, deployment
token, your password. These are secrets.

---

## Common problems (check this first if you get an error)

| Problem | Reason / Solution |
|---------|-------------------|
| Storage or Function App name is "taken" | The name must be unique in the whole world. Change the numbers and tell Daniyal the new name. |
| CORS error when submitting from the website | Check Step 9 again. The exact website URL must be in the CORS list. Do not forget to click Save. |
| Status is `failed` | Read the `error` column of that invoice in Table `InvoiceJobs`. Common reason: wrong container/queue/table name, or settings not saved (Step 6). |
| Status is stuck at `queued` | Restart the Function App (Overview → Restart). If still stuck, check the queue name — it must be `invoice-requests`. |
| GitHub Actions is red | Open the error. Common reason: secret name is wrong (it must be exactly `AZURE_FUNCTIONAPP_PUBLISH_PROFILE`) or the publish profile is old — download a new one and update the secret. |
| First request is very slow | This is normal. It is called a cold start. Before the defence, send one test invoice to warm it up. |
| PDF download link does not work | The link works for only 15 minutes. Open the status URL again to get a new link. |
| Service is not available in the region | Try the other region (`UAE North`), but then create **all** resources in that same region and tell Daniyal. |

---

## Appendix A — `.github/workflows/deploy-functions.yml`

Create this file in GitHub and paste this full text:

```yaml
name: Deploy functions to Azure Functions

on:
  push:
    branches: [main]
    paths:
      - "functions/**"
      - ".github/workflows/deploy-functions.yml"
  workflow_dispatch:

env:
  AZURE_FUNCTIONAPP_NAME: func-invoice-pdf
  AZURE_FUNCTIONAPP_PACKAGE_PATH: functions
  PYTHON_VERSION: "3.11"

jobs:
  build-and-deploy:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout
        uses: actions/checkout@v4
      - name: Setup Python ${{ env.PYTHON_VERSION }}
        uses: actions/setup-python@v5
        with:
          python-version: ${{ env.PYTHON_VERSION }}
      - name: Install dependencies
        shell: bash
        run: |
          pushd ${{ env.AZURE_FUNCTIONAPP_PACKAGE_PATH }}
          python -m pip install --upgrade pip
          pip install -r requirements.txt --target=".python_packages/lib/site-packages"
          popd
      - name: Deploy to Azure Functions
        uses: Azure/functions-action@v1
        with:
          app-name: ${{ env.AZURE_FUNCTIONAPP_NAME }}
          package: ${{ env.AZURE_FUNCTIONAPP_PACKAGE_PATH }}
          publish-profile: ${{ secrets.AZURE_FUNCTIONAPP_PUBLISH_PROFILE }}
          scm-do-build-during-deployment: true
          enable-oryx-build: true
```

> If your Function App name is not `func-invoice-pdf`, write your new
> name in `AZURE_FUNCTIONAPP_NAME` above.

## Appendix B — `.github/workflows/deploy-frontend.yml`

Create this only if Azure did not create the workflow itself in Step 10b:

```yaml
name: Deploy frontend to Azure Static Web Apps

on:
  push:
    branches: [main]
    paths:
      - "frontend/**"
      - ".github/workflows/deploy-frontend.yml"
  workflow_dispatch:

jobs:
  build_and_deploy:
    runs-on: ubuntu-latest
    name: Build and deploy frontend
    steps:
      - uses: actions/checkout@v4
      - name: Build and deploy
        id: builddeploy
        uses: Azure/static-web-apps-deploy@v1
        env:
          VITE_API_BASE_URL: ${{ vars.VITE_API_BASE_URL }}
        with:
          azure_static_web_apps_api_token: ${{ secrets.AZURE_STATIC_WEB_APPS_API_TOKEN }}
          repo_token: ${{ secrets.GITHUB_TOKEN }}
          action: "upload"
          app_location: "frontend"
          output_location: "dist"
```
