# YuriThai 日次情報収集 スケジュールタスク設定

Claude デスクトップアプリのサイドバー「Scheduled」から新規タスクを作成し、以下をコピペする。
（以前の「週2回（月・木）」のタスクは削除してください）

---

## タスク名
【毎日】YuriThai 新作情報チェック＆更新案作成

## 実行スケジュール
- **毎日 10:00 JST**（繰り返し：毎日）

## 説明
ニュース／ファンアカウントで候補を拾い、公式アカウントで裏取りしてから更新案をチャットで提示

## プロンプト（ここから下をコピペ）

※ `{FEED_KEY}` の部分は、Vercel に登録した `INSTAGRAM_FEED_SECRET` の値に置き換えてから貼ってください（この md ファイル自体には書かないこと）。

---

あなたは YuriThai（yurithai.jp / Hana のタイGL情報サイト）の情報更新担当です。今日は日次の情報収集です。

取得には YuriThai 自身の API（Instagram Graph API 経由・無料）を使います。Apify は使いません。

### Step 1: 設定ファイル読み込み
`/Users/miyuhanahisa/Documents/GL/yurithai-app/scripts/scrape-config.json` を Read ツールで読み込み、リード元・公式アカウント・保留中監視フラグ（monitoring_flags）を把握する。

### Step 2: ニュース／ファンアカウントから候補検知
web_fetch で次の URL を取得する（`{SINCE}` は2日前の日付 YYYY-MM-DD。前日分を取りこぼさないよう1日重ねる）：

```
https://yurithai.jp/api/instagram/feed?group=leads&since={SINCE}&key={FEED_KEY}
```

レスポンスの `accounts[].posts[]`（timestamp / caption / permalink）を読む。`failed` に何か入っていたら報告に含める。

### Step 3: 既存コンテンツ読み込み
- `content/dramas.json`（完結作品）
- `content/watching.json`（放送中）
- `content/upcoming.json`（公開予定）
- `content/actresses.json`（女優）
タイトル・slug・cast_pair を抽出して照合用のセットにする。

### Step 4: 候補分類
取得した投稿を以下に分類：
- **新規ドラマ候補**: YuriThai に無いタイトル・ハッシュタグ
- **既存ドラマ更新候補**: 既存作品の新情報（放送日確定、キャスト追加、撮影開始、予告公開など）
- **女優/ペア単独ニュース**: 受賞、イベント、個人ニュース
- **対象外**: BL、男女カップル、GL以外のゴシップ、ブランド案件

候補が0件なら Step 5 は飛ばす。

### Step 5: 公式クロスチェック（一次情報厳格ルール）
**ファンアカウントの情報をそのまま採用しない。** 候補ごとに：
1. 投稿キャプションのタグ・メンションや設定ファイルの official_accounts から、該当の公式アカウント（事務所・作品専用アカウント・サブブランド）を特定する。サブブランド（例: @change2561original, @hgl3.5）も必ず含める
2. 公式アカウントだけをまとめて取得する（カンマ区切り、最大10件程度）：
```
https://yurithai.jp/api/instagram/feed?accounts={公式ユーザー名,公式ユーザー名}&limit=30&key={FEED_KEY}
```
3. 公式投稿で同じ情報が確認できるか照合する
4. 一致 → 採用候補、不一致 or 公式投稿なし → **保留**（掲載しない）
5. 設定ファイルに無い公式アカウントは `rejected` として返ってくる。その場合は「設定ファイルに追加すべき公式アカウント候補」として報告する（勝手に設定は変えない）

### Step 6: 監視フラグ確認
monitoring_flags.pending_verification の各候補について、check_accounts を Step 5 と同じ方法で取得し、公式告知が出ていないかチェック。出ていれば報告。

### Step 7: 放送状況の自動チェック
watching.json で today > end_date の作品があれば「完結へ移動候補」として報告。
upcoming.json で放送日が確定し、start_date - 7日を過ぎている作品があれば「watching へ移動候補」として報告。

### Step 7b: 女優 birth_date の副次収集
取得済み投稿のキャプションから "Happy Birthday" / "HBD" / "สุขสันต์วันเกิด" を検出。
- @IG タグのハンドルで `actresses.json` を照合
- 一致した actress の birth_date が null なら「birth_date 候補: XX-MM-DD」として報告（年は不明）
- 既存値と月日が一致すればサイレント、不一致（±1日のタイムゾーン差を除く）は要注意として報告

### Step 8: 報告フォーマット
候補も更新も無い日は「本日の更新候補はありません」と1行だけ報告して終了。ある日は以下の形式：

```
📅 {YYYY-MM-DD} YuriThai 情報チェック

## 新規ドラマ候補 (N件)
1. **{タイトル}** - {制作会社}
   - 公式確認: ✅/⏸️ @{公式アカウント}
   - キャスト/概要: ...
   - 掲載可否: 推奨/保留

## 既存ドラマ更新候補 (N件)
...

## 放送状況更新 (N件)
...

## 保留案件の進捗 (N件)
...

## 取得エラー・設定追加候補
...

## 次のアクション提案
A. 全件まとめて反映してコミット
B. 個別承認してから反映
C. 今回はスキップ
```

### Step 9: Hana の承認を待つ
勝手に JSON を書き換えない。Hana の指示を受けてから編集 → commit。

### 重要ポリシー
- **一次情報のみ公開**: 公式アカウント投稿で裏取りできないものは掲載しない
- **参考文献は公式ユーザー名のみ**: `情報元: @{official_username}` 形式、記事URL不要
- **ファンアカウントは内部リードのみ**: 公開ソースに一切出さない
- **GL以外は掲載しない**: BL、男女カップル、ゴシップは対象外
- **FEED_KEY を報告やコミットに書かない**

### 失敗時
- API が `401` → FEED_KEY の設定ミス。Hana に報告して終了
- `failed` の error に「token」「expired」「session」「OAuthException」などが含まれる → **Instagram トークンの再認可が必要**。「グラフAPIエクスプローラで YuriThai Fetcher の Generate Access Token を押し直し、Vercel の INSTAGRAM_ACCESS_TOKEN を更新してください」と報告して終了
- 一部アカウントだけ失敗 → 取れた分で続行し、失敗アカウントを報告
