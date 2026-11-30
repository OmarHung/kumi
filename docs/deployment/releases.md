# 發行版：發一版、從發行版安裝、一鍵升級

> 從 `docs/DEPLOYMENT.md` 拆出來的第 9 節，節號不變。主機上的更新程式怎麼裝、怎麼用見 `docs/OPERATIONS.md` 第 21 節。

## 9. 發行版

發行版是推 `v主.次.修` 標籤時由 `.github/workflows/release.yml` 建出來的：四個多平台（`linux/amd64`、`linux/arm64`）的映像檔推到 `ghcr.io/<擁有者>/`，每一個附建置來源證明（attestation），再建一個 GitHub Release，附 `kumi-release.txt`。主機上的更新程式（`scripts/ops/updater.sh`，用法見 `docs/OPERATIONS.md` 第 21 節）靠它確認要拉哪些映像檔。

| 映像檔 | 內容 |
|---|---|
| `kumi-api` | API 主機加網頁（根目錄的 `Dockerfile`），帶 `KUMI_BUILD=release` 與標籤的提交 |
| `kumi-backup` | 備份服務（`deploy/pg-tools/Dockerfile`，基底是 `compose.yaml` 的 `x-postgres-image`） |
| `kumi-ai-worker` | 主機 AI 代理的 worker（`deploy/ai-worker/Dockerfile`） |
| `kumi-ai-egress` | worker 的出口代理（`deploy/ai-worker/egress-proxy`） |

標籤是 `ghcr.io/<擁有者>/<名稱>:<版本>`（不帶 `v`）；更新程式一律用 digest 拉，不用標籤。

### 9.1 發一版

1. 在 `main` 上、工作目錄乾淨：`bash scripts/release/prepare.sh <版本>`（例如 `0.2.0`）。它檢查版本要比 `src/Kumi.Api/Kumi.Api.csproj` 現在的 `<Version>` 新、把它改掉、沒有 `docs/releases/<版本>.md` 就建一份範本。它不提交、不打標籤、不推送。
2. 寫完 `docs/releases/<版本>.md`：給自架的人看，這一版有什麼、升級時要手動做什麼。這個 repo 是公開的，不寫內部資訊。這一版不能從舊版直接升級時，改同一個 csproj 的 `<KumiMinUpgradeFrom>`。
3. 跑完整的檢查（`dotnet test`、`web/` 的檢查），提交：`chore: 發行 <版本>`。
4. 打加註解的標籤：`git tag -a v<版本> -m "Kumi <版本>"`。
5. 推送：**先取得 repo 擁有者當次的同意**，再 `git push origin main` 與 `git push origin v<版本>`。推標籤才會觸發發行的流程。

**一次性的設定（發第一版之前做）**：寫套件庫與寫 Release 的兩個工作（`images`、`release`）掛在 `release` 環境，要在 GitHub 的 repo 設定裡建立它，不然任何能推標籤的人都能發行：

1. Settings → Environments → New environment，名稱 `release`；勾 Required reviewers，加必要的審核者（repo 擁有者）。審核者核准之前，映像檔不會推、Release 不會建。
2. Settings → Rules → Rulesets → New tag ruleset：Target 是 `v*`，限制建立（Restrict creations），只讓擁有者或指定的角色能建立 `v*` 標籤。標籤的更新與刪除也一併限制。

workflow 先檢查（`verify`）：標籤是 `v主.次.修`、等於 csproj 的 `<Version>`、`<KumiMinUpgradeFrom>` 是版本號而且不比這一版新、標籤的提交在 `origin/main` 上、`docs/releases/<版本>.md` 存在而且寫過。任何一項不合就整個停下來，沒有推出任何東西。通過之後（`images` 等審核）四個映像檔各建一次（arm64 的 ai-worker 在模擬下建置，要等久一點），都成功才輪到 `release`（也等審核）：它先確認標籤還指向 `verify` 檢查過的提交，再用 `gh release create --draft` 建草稿並上傳 `kumi-release.txt`，成功之後才 `gh release edit --draft=false` 公開，主機的更新程式抓得到 Release 的時候說明檔一定已經在。已經有同名的 Release（上一次做到一半留下的草稿也算）時停下來說明，不覆蓋：到 Releases 看過、刪掉它之後 Re-run all jobs。重跑要選 Re-run all jobs，不要只重跑失敗的工作：映像檔的 digest 存成帶 `run_attempt` 的 artifact，`release` 只認同一個 attempt 的。只有 `images` 能寫套件庫，只有 `release` 能寫 repo 的內容。

標籤推出去又發現不對：不要移動標籤。刪掉 Release 與標籤，修好之後發下一個修補版（映像檔推上去就可能有人拉走，同一個版本號不重用）。

### 9.2 `kumi-release.txt`

一行一個 `鍵=值`，LF，沒有空白，最多 4 KiB；不認得的鍵略過。由 `scripts/release/write-manifest.sh` 產生，每個值先檢查格式。

```
format=1
version=0.2.0
commit=<40 碼小寫十六進位>
min_from=0.1.0
api=ghcr.io/<擁有者>/kumi-api@sha256:<64 碼>
backup=ghcr.io/<擁有者>/kumi-backup@sha256:<64 碼>
ai_worker=ghcr.io/<擁有者>/kumi-ai-worker@sha256:<64 碼>
ai_egress=ghcr.io/<擁有者>/kumi-ai-egress@sha256:<64 碼>
```

`min_from` 是可以直接升級過來的最舊版本，目前的版本比它舊時更新程式拒絕，要先手動升到中間的版本。

### 9.3 第一次推映像檔之後：把套件改成公開

個人帳號的套件預設是**私有**的，主機拉不下來。第一次發行之後，到 GitHub 的個人頁面的 Packages，把 `kumi-api`、`kumi-backup`、`kumi-ai-worker`、`kumi-ai-egress` 四個都開來，Package settings → Danger Zone → Change visibility → Public（公開之後不能再改回私有）。之後的版本沿用，不用再改。確認：

```
docker logout ghcr.io
docker pull ghcr.io/<擁有者>/kumi-api:<版本>
```

沒有登入也拉得下來才算好。每個套件還要在 Package settings 的 Manage Actions access 確認這個 repo 有寫入權限（第一次由 workflow 推上去時會自動連結 repo，沒連結就手動加）。

### 9.4 從發行版安裝

安裝目錄要是 git clone、停在發行版的標籤上：更新程式靠它判斷目前的版本，`compose.yaml` 與維運腳本也跟著標籤走。

```
git clone --branch v<版本> https://github.com/<擁有者>/kumi.git
cd kumi
```

接著照 `docs/OPERATIONS.md` 設 `.env`（資料庫密碼、第一個擁有者等），然後不要自己建置，拉發行版的映像檔：

```
bash scripts/ops/updater.sh prefetch
bash scripts/ops/deploy-local.sh --no-build
```

`prefetch` 從這一版的 `kumi-release.txt` 取得 digest、驗過之後拉下四個映像檔，標成 compose 用的名字；`--no-build` 讓 `deploy-local.sh` 照常備份、遷移、啟動、等就緒，但不建置。要用一鍵升級再照 `docs/OPERATIONS.md` 第 21 節裝更新程式。

**放在反向代理後面的主機**（主機上的 nginx 或 Caddy 做 HTTPS，轉到 `127.0.0.1:<KUMI_PORT>`）：`compose.yaml` 是給一台主機自用的，對外網址、HTTPS、信任的代理這些設定放在安裝目錄的 `compose.override.yaml`（從 `deploy/host/compose.override.example.yaml` 複製來改）。`scripts/ops/` 的腳本有這個檔案時一律在 `compose.yaml` 之後讀它（`lib.sh` 的 `compose()`），它不進版控，一鍵升級切到新的標籤時留著。連接埠、api 與備份的記憶體上限、附件與備份的資料夾照舊用 `.env`（`KUMI_PORT`、`API_MEM_LIMIT`、`BACKUP_MEM_LIMIT`、`ATTACHMENTS_DIR`、`BACKUP_DIR`）。

- compose 的專案名稱預設是 `kumi`（容器、資料卷、映像檔都用它當前綴，資料庫的資料卷是 `kumi_db-data`）。要用別的名稱時，每個指令前面都帶 `COMPOSE_PROJECT_NAME=<名稱>`；更新程式裝成服務時會把它寫進服務的設定（`updater.sh install` 時帶著它）。
- 專案名稱不是 `kumi` 時，`ATTACHMENTS_DIR` 也要換成自己的資料夾（例如 `./data/<專案名稱>-attachments`）：腳本把 `data/attachments` 當成預設那一套的，別的專案用它會被擋下，免得兩套共用附件。
- 第一個擁有者已經建好的資料庫，`BOOTSTRAP_ADMIN_PASSWORD` 只是讓 compose 過得了必填的檢查（遷移時看到已經有帳號就什麼都不做），填一個隨機的值就好。
- 改了覆寫檔要再跑一次 `bash scripts/ops/deploy-local.sh --no-build` 才生效。
- 有 Data Protection 憑證時（`DATAPROTECTION_DIR`），**資料夾要讓 api 的 UID 1654 進得去**：從別的安裝搬過來、資料夾是 root 的 700 時，遷移會因為「讀不到憑證」停下。用 `sudo chown -R 1654 <資料夾> && sudo chmod 500 <資料夾> && sudo chmod 400 <資料夾>/<憑證>`（見 `docs/OPERATIONS.md` 第 20 節）。

### 9.5 一鍵升級與限制

- 升級由組織擁有者在後台「版本與升級」按下，主機上的更新程式執行：先備份、拉映像檔、換版、部署，失敗就退回程式（資料不自動還原）。步驟、狀態與出問題怎麼辦都在 `docs/OPERATIONS.md` 第 21 節。
- 只支援一台主機上的 docker compose（macOS、Linux）。沒有 Windows 主機版。
- Cloud Run 與其他雲端的部署沒有一鍵升級：後台只顯示有新版，換版照第 4 節手動做（把第 2 節建出來的映像檔換成發行版的映像檔也可以，用 `kumi-release.txt` 裡的 digest 部署，遷移照常先跑）。
- 開發用的工作目錄（不在標籤上、有未提交的修改）不能用一鍵升級，照舊自己建置、自己更新。
