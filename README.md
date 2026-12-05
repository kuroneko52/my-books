# my-books

[![License: MIT](https://img.shields.io/github/license/kuroneko52/my-books)](https://github.com/kuroneko52/my-books/blob/main/LICENSE)

公開可能で、自分で運用できる、単一チャンネル形式の個人図書記録アプリケーションです。

`my-books` はアプリケーション本体のリポジトリです。各デプロイ先はそれぞれ独立した図書記録です（例：`kuroneko-books`、`alice-books`）。訪問者は公開タイムラインを閲覧・検索でき、管理者はCloudflare Accessで保護された`/admin`から投稿を管理します。

## 使用技術

- アプリケーションの実行環境：Cloudflare Workers
- ルーティングとHTML応答：Hono
- 投稿の保存：Cloudflare D1
- `/admin`および全ての書き込みエンドポイントの保護：Cloudflare Access

自由形式の投稿本文とUTCタイムスタンプを保存します。公開タイムラインは古い投稿から新しい投稿へ並び、日本語表示と`Asia/Tokyo`で時刻を表示します。投稿本文に含まれる最初のURLから、登録時にタイトル・説明・書影を取得します。Amazonリンクは任意です。リンクやプレビュー画像がない投稿も登録できます。

## 記入例

```
タイトル
著者
（任意）リンク

感想本文
```

## 必要なもの

- Node.js 24.x LTS（セキュリティ修正が適用された最新の24.xリリース）
- Workers、D1、Cloudflare Accessを利用できるCloudflareアカウント
- 自分のアカウントで作成したD1データベース

Node.jsのメジャーバージョンは`.nvmrc`と`package-lock.json`で固定しています。24.x系のうちセキュリティ修正が適用された最新リリースを使用し、サポート期間中のNode.jsを利用してください。

## 自分の環境へデプロイする

1. リポジトリをクローンして依存関係をインストールします。

   ```sh
   git clone https://github.com/kuroneko52/my-books.git
   cd my-books
   nvm install
   nvm use
   node --version
   npm install
   ```

   `node --version`がサポート中の24.xリリースを示すことを確認してください。nvm以外のバージョン管理ツールを使う場合は、サポート中のNode.js 24.xをインストールしてください。

   依存関係を変更せず、`package-lock.json`に記録されたバージョンでクリーンインストールする場合は、代わりに`npm ci`を実行できます。

   ```sh
   npm ci
   ```

   `npm install`は依存関係を確認してインストールし、必要に応じて`package-lock.json`を更新します。依存関係を追加・更新する開発作業では`npm install`を使用してください。

2. `wrangler.jsonc`を編集します。`REPLACE_WITH_YOUR_D1_DATABASE_ID`を、Cloudflareアカウントで確認したデータベースIDへ置き換えてください。`database_name`は、D1データベース名と一致させます。設定例は`wrangler.jsonc.example`を参照してください。

3. リモートのD1データベースへスキーマとマイグレーションを適用します。これには書影・リンクプレビュー用の列追加も含まれます。

   ```sh
   npx wrangler d1 migrations apply YOUR_DB_NAME --remote
   ```

   `database_name`を変更した場合は、その名前を使用してください。

4. Cloudflareへ認証し、Workerをデプロイします。

   ```sh
   npx wrangler login
   npm run deploy
   ```

   WranglerがWorkerをビルドしてCloudflareアカウントへ公開します。最初は発行された`*.workers.dev`のアドレスで動作確認できます。必要になってから独自ドメインを設定できます。

5. デプロイ先のCloudflare Accessを設定します。

   1. Cloudflare Zero Trustへ移動します。
   2. `Access` → `Applications`でセルフホスト型アプリケーションを作成します。
   3. 対象ドメインとパスに`/admin*`を指定します。
   4. 自分のメールアドレスやIdentity Providerからのアクセスだけを許可するポリシーを追加します。

   `/admin*`を保護すると、管理ページと全ての書き込みエンドポイント（`/admin/api/...`）が保護されます。公開タイムラインの`/`と検索APIの`/api/posts`は公開されます。

6. Workerへシークレットを設定します。

   ```sh
   npx wrangler secret put CF_ACCESS_TEAM_DOMAIN
   npx wrangler secret put CF_ACCESS_AUD
   ```

   プロンプトに表示された入力要求へ、AccessチームドメインとApplicationのAUDタグを入力してください。Worker自体もAccess JWTを検証するため、ホスト側のAccess保護を省略しないでください。

7. `/`へアクセスしてタイムラインを閲覧・検索します。Cloudflare Accessの設定後、`/admin`へアクセスすると投稿・編集・削除ができます。

## ローカル開発

ローカルのD1データベースへスキーマとマイグレーションを適用し、開発サーバーを起動します。

```sh
npx wrangler d1 migrations apply YOUR_DB_NAME --local
npm run dev
```

管理ルートには有効なCloudflare Access JWTが必要です。ローカルUIを試す場合はテスト専用の設定を使い、本番へ認証を迂回する設定を絶対にデプロイしないでください。

## データの持ち出し

リポジトリに個人の投稿や認証情報は含めません。投稿は各運用者自身のD1データベースに保存されます。本番運用に備えるため、データを別の場所へ定期的にエクスポートして保管してください。例えば、WranglerのD1 exportコマンドを使ってSQL形式で保存できます。

```sh
npx wrangler d1 export YOUR_DB_NAME --remote --output=backup.sql
```

エクスポートファイルには投稿本文などの個人データが含まれるため、公開リポジトリへコミットせず、安全な場所で管理してください。

## 現在の制限

- プレビュー対象は投稿本文中で最初に見つかったURLです。URLのサイトがメタデータを提供しない場合、書影や説明を取得できないことがあります。
- 取得した書影は外部サイトの画像URLを参照します。画像が削除された場合や外部サイトがアクセスを拒否した場合は表示されません。
- 1回の一覧取得につき最大500件までです。ページネーションは今後追加します。
- アプリ内のアカウント管理機能はありません。管理者の識別とポリシーはCloudflare Accessが担当します。
