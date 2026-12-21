# Gist UserScripts

## Sale Wishlist Opener

[対象Gist](https://gist.github.com/shinderuman/571a55fc0f9e56156cae277ded0cf09c) / [wrapper.js](sale_wishlist_opener/wrapper.js)

- 優先・モンスターコミックス・長期登録パネルを表示。Shift+クリックで優先度を1〜3段階と解除の間で切り替える。
- 長期登録パネルは登録日からの経過日数で抽出し、登録日の降順に表示する（初期値180日、表示中のみ入力欄で変更可能）。
- 現在の発売日へスクロールし、「その他の機能」で一括リンク操作を行う。

初期日数・優先度上限・スキップ対象などは [`WISHLIST_CONFIG`](sale_wishlist_opener/wishlist_rules.js) で設定する。

## New Release Checker

[対象Gist](https://gist.github.com/shinderuman/d5116b8fdce5cdd1995c2a7a3be325f4) / [wrapper.js](new_release_checker/wrapper.js)

基準日（初期値は当日）より前・基準日以降・全件の作者リンクを一括で開く。
