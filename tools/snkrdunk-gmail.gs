/**
 * スニダンのお知らせメール → ワンピカード相場ウォッチ へ送る自動処理（Google Apps Script）。
 * Kento さんの Gmail（Google アカウント）で 10 分ごとに動き、スニダンの「お気に入りが出品／値下げされました」メールの
 * 件名と本文だけをアプリへ送る。送ったメールには Gmail のラベルを付けて、二度送らない。
 * スニダンのサイトにはアクセスしない（メールの内容だけを使う）。
 *
 * 使い方: script.google.com で新しいプロジェクトに貼り付け → setup を1回実行して許可する。
 * TOKEN（合言葉）はアプリ側の設定と対になっている。人に見せない・Git に入れない。
 */
const ENDPOINT = 'https://onepiece-card-watch.vercel.app/api/snkrdunk/mail';
const TOKEN = 'ここに合言葉';
const LABEL = 'soba-watch-imported';
const QUERY = 'from:no-reply@snkrdunk.com newer_than:2d (subject:出品されました OR subject:値下げされました) -label:' + LABEL;

/** 最初に1回だけ実行する: 10分ごとの自動実行を登録して、すぐ1回取り込む */
function setup() {
  ScriptApp.getProjectTriggers()
    .filter(function (t) { return t.getHandlerFunction() === 'checkSnkrdunkMail'; })
    .forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('checkSnkrdunkMail').timeBased().everyMinutes(10).create();
  checkSnkrdunkMail();
}

function checkSnkrdunkMail() {
  const label = GmailApp.getUserLabelByName(LABEL) || GmailApp.createLabel(LABEL);
  const threads = GmailApp.search(QUERY, 0, 30);
  if (threads.length === 0) return;
  const mails = [];
  threads.forEach(function (t) {
    t.getMessages().forEach(function (m) {
      mails.push({ id: m.getId(), subject: m.getSubject(), body: m.getPlainBody(), date: m.getDate().toISOString() });
    });
  });
  const res = UrlFetchApp.fetch(ENDPOINT, {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-ingest-token': TOKEN },
    payload: JSON.stringify({ mails: mails }),
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) {
    throw new Error('取り込みに失敗しました（' + res.getResponseCode() + '）: ' + res.getContentText().slice(0, 200));
  }
  threads.forEach(function (t) { t.addLabel(label); });
  console.log(res.getContentText().slice(0, 500));
}
