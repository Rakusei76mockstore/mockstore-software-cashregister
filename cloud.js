(function(){
var cfg=window.FIREBASE_CONFIG;
function $(i){return document.getElementById(i);}
function st(t){var e=$("cloudSt");if(e)e.textContent=t;}
if(!cfg||!window.firebase||!cfg.apiKey||/YOUR_/.test(cfg.apiKey)){
  window.MGTcloud={push:function(){},render:function(el){el.innerHTML='<p class="muted">クラウド保存は未設定です。SETUP-firebase.md の手順で firebase-config.js を設定してください。</p>';}};
  return;
}
firebase.initializeApp(cfg);
var auth=firebase.auth(),db=firebase.firestore(),DOM="@mogiten.example";
var user=null,uid2="",cm={},ready=false,t1=null,t2=null,msg="",box=null;
try{db.enablePersistence({synchronizeTabs:true}).catch(function(){});}catch(e){}
function ref(){return db.collection("stores").doc(user.uid);}
function err(e){var c=(e&&e.code)||"";st("☁ 同期エラー");console.error(e);msg=c==="permission-denied"?"保存が許可されていません(ルール設定を確認)":"同期に失敗しました。通信状況を確認してください";draw();}
function done(){db.waitForPendingWrites().then(function(){if(navigator.onLine)st("☁ 保存済");}).catch(function(){});}
function flush(){
  if(!user||!ready)return;
  var S=MGT.S(),ops=[],cur={};
  S.sales.forEach(function(s){var j=JSON.stringify(s);cur[s.id]=1;if(cm[s.id]!==j)ops.push(["s",s,j]);});
  Object.keys(cm).forEach(function(id){if(!cur[id])ops.push(["d",id]);});
  if(!ops.length)return;
  st(navigator.onLine?"☁ 同期中…":"☁ オフライン(復帰後に自動送信)");
  for(var i=0;i<ops.length;i+=400){
    var b=db.batch();
    ops.slice(i,i+400).forEach(function(o){
      if(o[0]==="s"){b.set(ref().collection("sales").doc(String(o[1].id)),o[1]);cm[o[1].id]=o[2];}
      else{b.delete(ref().collection("sales").doc(o[1]));delete cm[o[1]];}
    });
    b.commit().catch(err);
  }
  summary();done();
}
function summary(){if(!t2)t2=setTimeout(function(){t2=null;writeSummary();},8000);}
function writeSummary(){
  if(!user||!ready)return;
  var S=MGT.S(),g=MGT.group(),lines=[],tot=0;
  S.sales.forEach(function(s){tot+=s.total;});
  Object.keys(g).forEach(function(k){Object.keys(g[k]).forEach(function(p){lines.push({n:k,p:Number(p),q:g[k][p].q});});});
  ref().set({shop:S.shop,items:S.items,nid:S.nid,total:tot,count:S.sales.length,lines:lines,loginId:uid2,updated:firebase.firestore.FieldValue.serverTimestamp()},{merge:true}).catch(err);
  done();
}
function load(){
  ref().get().then(function(d){
    return ref().collection("sales").get().then(function(q){
      var cs=[],S=MGT.S();
      q.forEach(function(x){cs.push(x.data());});
      cm={};cs.forEach(function(s){cm[s.id]=JSON.stringify(s);});
      var useCloud=cs.length>0||(d.exists&&!S.sales.length);
      if(S.sales.length&&cs.length&&!confirm("クラウドに保存済みの記録があります。\n\nOK: クラウドの記録をこの端末に読み込む(この端末の記録は上書き)\nキャンセル: この端末の記録でクラウドを上書き"))useCloud=false;
      if(useCloud){var o=d.data()||{};MGT.replace({shop:o.shop||S.shop,items:o.items||S.items,nid:o.nid||S.nid,sales:cs});}
      ready=true;flush();writeSummary();draw();st("☁ 保存済");
    });
  }).catch(err);
}
auth.onAuthStateChanged(function(u){
  user=u;ready=false;cm={};
  if(!u){st("☁ 未ログイン");draw();return;}
  uid2=(u.email||"").replace(DOM,"");
  st("☁ 読み込み中…");draw();load();
});
window.addEventListener("online",function(){if(user)done();});
window.addEventListener("offline",function(){if(user)st("☁ オフライン(復帰後に自動送信)");});
function setMsg(t){msg=t;var e=$("cMsg");if(e)e.textContent=t;}
function cred(){
  var id=$("cid").value.trim().toLowerCase(),pw=$("cpw").value;
  if(!/^[a-z0-9._-]{3,30}$/.test(id)){setMsg("IDは半角英数字(. _ - 可)の3〜30文字にしてください");return null;}
  if(pw.length<6){setMsg("パスワードは6文字以上にしてください");return null;}
  return [id+DOM,pw];
}
function authErr(e){
  var c=(e&&e.code)||"",m={"auth/email-already-in-use":"そのIDはすでに使われています","auth/wrong-password":"IDまたはパスワードが違います","auth/invalid-credential":"IDまたはパスワードが違います","auth/user-not-found":"IDまたはパスワードが違います","auth/network-request-failed":"通信できません。電波を確認してください","auth/operation-not-allowed":"メール/パスワードのログインが有効になっていません","auth/unauthorized-domain":"このサイトのドメインがFirebaseで許可されていません"};
  setMsg(m[c]||("エラー: "+c));
}
async function deleteAccount(){
  if(!navigator.onLine){setMsg("オフライン中はアカウントを削除できません");return;}
  var pw=prompt("【警告】店舗アカウント「"+uid2+"」とクラウド上の売上データを完全に削除します。\nこの操作は取り消せません。\n\n削除を実行するにはパスワードを入力してください：");
  if(!pw)return;
  var btn=$("cDel");
  if(btn)btn.disabled=true;
  setMsg("削除処理中…");
  clearTimeout(t1);clearTimeout(t2);
  try{
    var credential=firebase.auth.EmailAuthProvider.credential(user.email,pw);
    await user.reauthenticateWithCredential(credential);
    ready=false;
    var salesSnap=await ref().collection("sales").get();
    for(var i=0;i<salesSnap.docs.length;i+=400){
      var b=db.batch();
      salesSnap.docs.slice(i,i+400).forEach(function(d){b.delete(d.ref);});
      await b.commit();
    }
    await ref().delete();
    await user.delete();
    MGT.replace({});
    msg="";
    alert("アカウントとクラウドのデータを削除しました。");
  }catch(e){
    console.error(e);
    ready=true;
    if(btn)btn.disabled=false;
    var c=(e&&e.code)||"";
    if(c==="auth/wrong-password"||c==="auth/invalid-credential"){
      setMsg("パスワードが違います");
    }else if(c==="permission-denied"){
      setMsg("削除が許可されていません(firestore.rulesを確認してください)");
    }else{
      setMsg("削除に失敗しました: "+(c||e.message));
    }
  }
}
function draw(){
  if(!box||!document.body.contains(box)){box=$("cloudBox");}
  if(!box)return;
  if(!user){
    box.innerHTML='<div class="muted">店舗ごとにIDとパスワードでアカウントを作ると、会計の記録が自動でクラウドに保存されます。</div>'+
    '<div class="row"><input id="cid" placeholder="店舗ID(半角英数字 例: 2a-takoyaki)" autocapitalize="off" autocomplete="username"></div>'+
    '<div class="row"><input id="cpw" type="password" placeholder="パスワード(6文字以上)" autocomplete="current-password"></div>'+
    '<div class="row"><button class="sub" id="cLogin" style="flex:1;font-weight:700">ログイン</button><button class="sub" id="cSign" style="flex:1">アカウント作成</button></div>'+
    '<div id="cMsg" class="muted">'+(msg||"")+'</div>';
    $("cLogin").onclick=function(){var c=cred();if(!c)return;auth.signInWithEmailAndPassword(c[0],c[1]).then(function(){msg="";}).catch(authErr);};
    $("cSign").onclick=function(){var c=cred();if(!c)return;auth.createUserWithEmailAndPassword(c[0],c[1]).then(function(){msg="";}).catch(authErr);};
  }else{
    box.innerHTML='<div style="font-size:18px;font-weight:700">ログイン中: '+uid2+'</div><div class="muted">会計のたびに自動で保存されます。同じアカウントを複数の端末で同時に使わないでください。</div>'+
    '<div class="row"><button class="sub" id="cSync" style="flex:1">今すぐ同期</button><button class="sub" id="cOut" style="flex:1">ログアウト</button></div>'+
    '<div class="row"><button class="sub" id="cDel" style="flex:1;color:#c92a2a;border-color:#c92a2a">アカウントを削除</button></div>'+
    '<div id="cMsg" class="muted">'+(msg||"")+'</div>';
    $("cSync").onclick=function(){flush();writeSummary();};
    $("cOut").onclick=function(){
      if(!navigator.onLine){setMsg("オフライン中はログアウトできません(未送信の記録が消えるため)");return;}
      st("☁ 送信確認中…");
      db.waitForPendingWrites().then(function(){return auth.signOut();}).then(function(){MGT.replace({});msg="";});
    };
    $("cDel").onclick=deleteAccount;
  }
}
window.MGTcloud={push:function(){if(!user||!ready)return;clearTimeout(t1);t1=setTimeout(flush,800);},render:function(el){box=el;draw();}};
})();