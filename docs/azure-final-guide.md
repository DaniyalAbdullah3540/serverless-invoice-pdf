# Azure Cloud — Final Guide (Team Member ke liye)

> **Ye final guide hai.** Purani `azure-setup.md` file delete kar di gayi hai,
> ab sirf isi file ko follow karna hai. Har step order se karo, beech mein
> koi step skip mat karo. Jahan checkbox `☐` hai, kaam ho jaye to tick kar do.

**Project:** Automated Serverless Invoice & PDF Generation
**Repo:** https://github.com/DaniyalAbdullah3540/serverless-invoice-pdf
**Frontend (abhi live, demo mode):** https://serverless-invoice-pdf.vercel.app

---

## 0. Tumhara kaam kya hai?

Pehle ye samajh lo ke kya ho chuka hai aur tumhe kya karna hai:

| Cheez | Halat |
|-------|-------|
| Frontend code (React) | ✅ Ban chuka hai, Vercel par live hai (demo mode) |
| Backend code (Python Azure Functions) | ✅ Repo ke `functions/` folder mein ready hai |
| **Azure cloud setup** | ❌ **Ye tumhara kaam hai** — is guide se complete hoga |
| Frontend ko backend se jorna | ❌ Azure banne ke baad, Step 10 mein hai |

Matlab tumhe **code nahi likhna**. Tumhe sirf Azure par resources banane
hain, backend deploy karna hai, frontend connect karna hai, aur test kar
ke Daniyal ko report bhejni hai (Step 13).

### 3 golden rules — ye kabhi mat torna

1. **Password share nahi karna.** Group members ko Step 3 mein IAM se
   access do, apna Azure login kisi ko mat do.
2. **Secret cheezein GitHub ya chat mein mat daalna.** Connection string,
   publish profile, deployment token — ye sirf GitHub Secrets ya Azure
   settings mein jayengi, code mein kabhi nahi.
3. **Budget pehle, baaki sab baad mein.** Step 2 wala $80 budget lagaye
   baghair koi resource mat banao, warna $100 credit khatam ho sakta hai.

### Naam bilkul yehi rakhna hai

Naam change karoge to code aur workflow toot jayega. Sirf storage account
ke aakhir mein 4 number apne lagane hain (Step 4 mein samjhaya hai).

| Cheez | Naam |
|-------|------|
| Resource Group | `rg-serverless-invoice` |
| Region | `Central India` (na mile to `UAE North`) — **jo choose karo, sab resources mein wahi region** |
| Storage Account | `stinvoice` + 4 number, masalan `stinvoice4821` |
| Queue | `invoice-requests` |
| Blob Container | `invoices` (Private) |
| Table | `InvoiceJobs` |
| Function App | `func-invoice-pdf` |
| Application Insights | `appi-invoice-pdf` |
| Static Web App | `swa-invoice-generator` |

---

## Step 1 — Resource Group banao

Resource Group ek dabba hai, project ki saari Azure cheezein is ke andar
rahengi. Is se cost track karna aur aakhir mein delete karna asaan hota hai.

1. https://portal.azure.com par login karo (jis account par **$100 Azure
   for Students** credit hai, wahi account use karna hai).
2. Upar search bar mein **Resource groups** likho, kholo.
3. **Create** par click karo.
4. Subscription: apni Azure for Students wali select karo.
5. Resource group name: `rg-serverless-invoice`
6. Region: `Central India`
7. **Review + create** → **Create**.

☐ Resource Group ban gaya.

---

## Step 2 — $80 Budget aur alerts lagao (lazmi hai)

Guidelines ki requirement hai. Is ke baghair aage mat barho.

1. Portal search mein **Cost Management** kholo.
2. Left side **Budgets** → **Add**.
3. Scope: apni subscription (ya Resource Group `rg-serverless-invoice`).
4. Name: `invoice-project-budget`
5. Amount: **80** (USD).
6. Alert conditions mein 3 alerts banao: **50%**, **75%**, **90%**.
7. Har alert par **saare group members ki emails** daalo.
8. **Create** kar do.

☐ Budget ban gaya, sab members ko email aa gayi.
☐ Budget wali screen ka screenshot le lo (defence mein lagega).

---

## Step 3 — Group members ko access do

1. **Resource groups** → `rg-serverless-invoice` kholo.
2. Left side **Access control (IAM)** → **Add** → **Add role assignment**.
3. Role: **Contributor** select karo → **Next**.
4. **Select members** mein Daniyal aur baaki group members ki emails
   add karo → **Review + assign**.

☐ Har member ko `rg-serverless-invoice` apne Azure portal mein nazar
aa raha hai. (Na aaye to email ki spelling check karo.)

---

## Step 4 — Storage Account banao (Queue + Blob + Table)

Backend ka saara data yahin rahega: queue mein requests, blob mein PDF
files, table mein har invoice ki status.

1. Portal search: **Storage accounts** → **Create**.
2. Resource Group: `rg-serverless-invoice`
3. Storage account name: `stinvoice` ke aage koi 4 number lagao,
   masalan `stinvoice4821`. Naam sirf chhote letters aur number mein
   hoga, aur poori duniya mein unique hona chahiye — agar "name taken"
   aaye to number badal do.
4. Region: wahi jo Step 1 mein choose ki thi.
5. Performance: **Standard**, Redundancy: **Locally-redundant storage (LRS)**.
6. **Review + create** → **Create**. Banne mein 1–2 minute lagenge.

Ab is storage account ke andar 3 cheezein banao. Storage account kholo:

7. Left side **Queues** → **+ Queue** → naam: `invoice-requests` → OK.
8. Left side **Containers** → **+ Container** → naam: `invoices`,
   Public access level: **Private (no anonymous access)** → Create.
   ⚠️ Private hi rakhna hai, public karoge to security marks katega.
9. Left side **Tables** → **+ Table** → naam: `InvoiceJobs` → OK.

☐ Storage account ban gaya, naam note kar lo: `stinvoice________`
☐ Queue, Container (Private), Table — teeno ban gaye.

---

## Step 5 — Function App banao (backend yahan chalega)

1. Portal search: **Function App** → **Create**.
2. Hosting plan: **Consumption** select karo (yehi sasta/serverless hai,
   App Service plan wala mat lena).
3. Resource Group: `rg-serverless-invoice`
4. Function App name: `func-invoice-pdf`
   (agar naam taken aaye to `func-invoice-pdf-` ke aage 4 number lagao
   aur **Daniyal ko foran batao**, kyunke phir kuch jagah naam update
   karna parega.)
5. Runtime stack: **Python**, Version: **3.11**
6. Region: wahi purani wali.
7. Operating System: **Linux**.
8. Storage account: Step 4 wala select karo.
9. **Monitoring** tab mein **Application Insights: Enable** karo,
   naam `appi-invoice-pdf` rakho. (Ye defence demo ke logs ke liye hai.)
10. **Review + create** → **Create**.

☐ Function App ban gaya. Us ka URL ye hoga:
`https://func-invoice-pdf.azurewebsites.net`

---

## Step 6 — Function App ki settings check karo

1. Function App kholo → left side **Settings** → **Environment variables**
   (kuch portals par isay **Configuration** kehte hain).
2. Ye settings honi chahiye. Jo na ho, **Add** kar ke daal do, phir
   upar **Apply / Save** lazmi dabana hai:

| Setting ka naam | Value |
|-----------------|-------|
| `AzureWebJobsStorage` | Pehle se honi chahiye (storage ki connection string). **Isay kisi ko bhejna nahi, Git mein nahi daalna.** |
| `FUNCTIONS_WORKER_RUNTIME` | `python` |
| `INVOICE_QUEUE` | `invoice-requests` |
| `INVOICE_CONTAINER` | `invoices` |
| `INVOICE_TABLE` | `InvoiceJobs` |
| `SAS_EXPIRY_MINUTES` | `15` |

☐ Saari settings save ho gayi hain.

---

## Step 7 — Backend deploy karo (GitHub Actions se)

CI/CD ke marks isi ke hain, is liye yehi tareeqa use karna hai.
Workflow files GitHub mein haath se add karni hongi (Muse inhein push
nahi kar sakta, GitHub ki permission nahi hai).

### 7a. Workflow file banao

1. Repo kholo: https://github.com/DaniyalAbdullah3540/serverless-invoice-pdf
2. **Add file** → **Create new file**.
3. File name mein bilkul ye likho: `.github/workflows/deploy-functions.yml`
   (slash likhte hi folders khud ban jayenge.)
4. Neeche **Appendix A** wala poora YAML copy kar ke paste kar do.
5. **Commit changes** kar do.

### 7b. Secret daalo

1. Azure Portal → Function App → upar **Get publish profile** → file
   download hogi. Is file ko kholo, andar ka saara text copy karo.
   ⚠️ Ye secret hai — chat mein mat bhejna, sirf agle step mein daalna hai.
2. GitHub repo → **Settings** → **Secrets and variables** → **Actions**
   → **New repository secret**.
3. Name: `AZURE_FUNCTIONAPP_PUBLISH_PROFILE`
4. Secret mein wo copy kiya hua text paste karo → **Add secret**.

### 7c. Deploy chalao

1. GitHub repo → **Actions** tab → **Deploy functions to Azure Functions**
   → **Run workflow** → **Run workflow**.
2. 2–4 minute wait karo. Green tick ✅ aa jaye to deploy ho gaya.
3. Red cross ❌ aaye to error khol kar parho, phir neeche wali
   "Aam ghaltiyan" table dekho. Phir bhi na ho to error ka screenshot
   Daniyal ko bhejo (secret wala hissa chhupa kar).

☐ Workflow green ho gaya, backend deploy ho gaya.

> **Backup tareeqa** (sirf agar Actions bar bar fail ho): VS Code mein
> Azure Functions extension install kar ke `functions/` folder par
> right-click → **Deploy to Function App** → `func-invoice-pdf` select
> karo. Lekin koshish pehle Actions wali hi karni hai.

---

## Step 8 — Backend test karo

Deploy ke baad ye test lazmi hai. Computer par terminal kholo aur ye
command chalao (Windows par PowerShell, Mac/Linux par Terminal):

```bash
curl -X POST https://func-invoice-pdf.azurewebsites.net/api/invoices ^
  -H "Content-Type: application/json" ^
  -d "{\"seller\":{\"name\":\"Example Store, Lahore\",\"email\":\"hello@example.com\"},\"buyer\":{\"name\":\"Ali Raza\",\"email\":\"ali@example.com\"},\"invoiceDate\":\"2026-12-12\",\"dueDate\":\"2026-12-26\",\"currency\":\"PKR\",\"items\":[{\"description\":\"Logo design\",\"qty\":1,\"rate\":15000}],\"taxPercent\":0,\"discount\":0,\"notes\":\"Test invoice\"}"
```

(Mac/Linux par `^` ki jagah `\` lagana hai, aur andar wale `\"` ki jagah
sirf `"` chalega.)

Sahi jawab aisa aayega:

```json
{"invoiceId": "INV-20261212-0001", "status": "queued", "statusUrl": "/api/invoices/INV-20261212-0001/status"}
```

Phir browser mein ye kholo (invoiceId apna wala lagao):
`https://func-invoice-pdf.azurewebsites.net/api/invoices/INV-20261212-0001/status`

Pehle `queued` ya `processing` aayega, kuch seconds baad `ready` aur ek
`downloadUrl` milega. Wo link kholo — PDF download hona chahiye.

☐ POST par `202` aur invoiceId mila.
☐ Status `ready` hua aur PDF download ho gaya.
☐ Azure Portal mein Container `invoices` ke andar PDF file nazar aayi.
☐ Table `InvoiceJobs` mein is invoice ki status `ready` hai.

---

## Step 9 — CORS lagao (frontend ko backend se baat karne do)

Ye na lagaya to website se submit karne par browser error dega.

1. Function App → **API** → **CORS**.
2. **Allowed origins** mein ye dono add karo, ek ek kar ke:
   - `https://serverless-invoice-pdf.vercel.app`
   - `http://localhost:5173`
3. Agar list mein `*` hai to usay **delete** kar do.
4. **Save** kar do.

☐ CORS save ho gaya.

---

## Step 10 — Frontend connect karo

Ab frontend ko batao ke asal backend kahan hai. Do jagah karna hai:

### 10a. Vercel wali site (jo abhi live hai)

Ye Daniyal karega (Vercel us ke account par hai) — tum bas usay
Function App ka URL bhej do: `https://func-invoice-pdf.azurewebsites.net`
Wo Vercel mein `VITE_API_BASE_URL` setting daal kar dobara deploy kar dega.

### 10b. Azure Static Web App (defence ke liye asal frontend)

1. Portal search: **Static Web Apps** → **Create**.
2. Resource Group: `rg-serverless-invoice`, Name: `swa-invoice-generator`,
   Plan: **Free**, Region: jo qareeb mile.
3. Deployment source: **GitHub** → apna account connect karo → repo
   `serverless-invoice-pdf`, branch `main`.
4. Build details: App location: `frontend`, Output location: `dist`.
5. **Review + create** → **Create**.
6. Azure khud GitHub mein ek workflow file aur ek secret bana dega.
   Phir GitHub repo → **Settings** → **Secrets and variables** →
   **Actions** → **Variables** tab → **New repository variable**:
   Name: `VITE_API_BASE_URL`,
   Value: `https://func-invoice-pdf.azurewebsites.net`
   (aakhir mein slash `/` nahi lagana, `/api` bhi nahi likhna.)
7. Agar Azure ne workflow file nahi banayi, to **Appendix B** wala YAML
   use kar ke `.github/workflows/deploy-frontend.yml` khud banao, aur
   Static Web App ke **Manage deployment token** se token le kar GitHub
   secret `AZURE_STATIC_WEB_APPS_API_TOKEN` mein daalo.
8. Static Web App ka URL kholo (kuch aisa hoga:
   `https://swa-invoice-generator.<region>.azurestaticapps.net` —
   asal URL portal mein likha hoga), invoice submit kar ke dekho.

☐ Azure wali site se invoice submit hua, Queued → Processing → Ready
hua, PDF download ho gaya. **Yehi asal demo hai.**

---

## Step 11 — Application Insights check karo (defence demo)

1. Portal mein **Application Insights** → `appi-invoice-pdf` kholo.
2. **Live Metrics** kholo, phir dusri tab mein website se ek invoice
   submit karo.
3. Live Metrics mein request aur function execution nazar aana chahiye.
4. **Logs / Traces** mein `InvoiceSubmitted` aur `PdfGenerated` search
   kar ke dekho, dono milne chahiye.

☐ Live Metrics mein activity nazar aayi.
☐ Screenshot le liya (defence mein dikhana hai).

---

## Step 12 — Cost check karo

1. **Cost Management** → **Cost analysis** kholo.
2. Ab tak ka kharcha dekho — $1 se kam hona chahiye.
3. Screenshot le lo.

☐ Cost check ho gaya, screenshot le liya.

---

## Step 13 — Daniyal ko report bhejo (kaam khatam)

Ye sab bhej do, phir tumhara kaam complete hai:

- ☐ Region jo choose ki thi
- ☐ Storage account ka poora naam
- ☐ Function App ka URL
- ☐ Azure Static Web App ka URL
- ☐ Test invoice ka invoiceId aur download hua PDF
- ☐ Budget wala screenshot
- ☐ Application Insights / Live Metrics wala screenshot
- ☐ Cost analysis wala screenshot

⚠️ **Ye bilkul mat bhejna:** connection string, publish profile,
deployment token, apna password. Ye secret hain.

---

## Aam ghaltiyan (error aaye to pehle ye dekho)

| Masla | Wajah / hal |
|-------|-------------|
| Storage ya Function App ka naam "taken" hai | Naam duniya bhar mein unique hota hai. Number badal do, aur Daniyal ko naya naam batao. |
| Website se submit par CORS error | Step 9 dobara check karo — website ka exact URL CORS list mein hona chahiye, Save dabana mat bhoolo. |
| Status `failed` aa raha hai | Table `InvoiceJobs` mein us invoice ki `error` column parho. Aksar wajah: container/queue/table ka naam ghalat, ya settings save nahi hui (Step 6). |
| Status `queued` par atka hai | Function App restart karo (Overview → Restart). Phir bhi na ho to queue ka naam check karo: `invoice-requests` hi hona chahiye. |
| GitHub Actions red ho gaya | Error kholo. Aksar wajah: secret ka naam ghalat likha hai (`AZURE_FUNCTIONAPP_PUBLISH_PROFILE` bilkul yehi hona chahiye) ya publish profile purana hai — naya download kar ke secret update karo. |
| Pehli request bohat slow hai | Ye normal hai, isay cold start kehte hain. Defence se pehle ek test invoice bhej kar garam kar lena. |
| PDF download link kaam nahi karta | Link sirf 15 minute chalta hai. Status wala URL dobara kholo, naya link mil jayega. |
| Region mein service available nahi | Dusri region (`UAE North`) try karo, lekin phir **saare** resources usi region mein banao aur Daniyal ko batao. |

---

## Appendix A — `.github/workflows/deploy-functions.yml`

GitHub mein ye file bana kar ye poora text paste kar do:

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

> Agar Function App ka naam `func-invoice-pdf` se alag rakha tha, to
> upar `AZURE_FUNCTIONAPP_NAME` mein wahi naya naam likho.

## Appendix B — `.github/workflows/deploy-frontend.yml`

Sirf tab banana hai jab Azure ne Step 10b mein khud workflow na banaya ho:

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
