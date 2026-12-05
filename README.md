# my-books

[![License: MIT](https://img.shields.io/github/license/kuroneko52/my-books)](https://github.com/kuroneko52/my-books/blob/main/LICENSE)

公開可能で、自分で運用できる、単一チャンネル形式の個人図書記録アプリケーションです。

`my-books` はアプリケーション本体のリポジトリです。各デプロイ先はそれぞれ独立した図書記録です（例：`kuroneko-books`、`alice-books`）。訪問者は公開タイムラインを閲覧・検索でき、管理者はCloudflare Accessで保護された`/admin`から投稿を管理します。

## 使用技術

- アプリケーションの実行環境：Cloudflare Workers
- ルーティングとHTML応答：Hono
- 投稿の保存：Cloudflare D1
- `/admin`および全ての書き込みエンドポイントの保護：Cloudflare Access

投稿本文に含まれる最初のURLから、登録時にタイトル・説明・書影を取得します。Amazonリンクを含める必要はありません。

## 記入例

```
タイトル
著者
（任意）リンク

感想本文
```

## データベース

リモートまたはローカルのD1へ以下を適用します。

```sh
npx wrangler d1 migrations apply YOUR_DB_NAME --remote
```

ローカル開発では `--remote` を `--local` に置き換えてください。

## 現在の制限

- 最初に見つかったURLからプレビューを取得します。
- 書影が取得できない場合は、リンクカードのみ表示します。
- 初期版では1回の一覧取得につき最大500件までです。
- アプリ内のアカウント管理機能はありません。管理者の識別とポリシーはCloudflare Accessが担当します。
