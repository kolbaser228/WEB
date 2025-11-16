import { api, setToken } from './api.js';

export function renderAuth(root){
  root.innerHTML=`
  <form id="authForm">
    <h2>Авторизація</h2>
    <input id="login" placeholder="Логін"><br>
    <input id="pass" type="password" placeholder="Пароль"><br>
    <button id="reg" type="button">Реєстрація</button>
    <button id="log" type="button">Увійти</button>
    <div id="msg"></div>
  </form>`;

  const msg=root.querySelector('#msg');
  root.querySelector('#reg').onclick=()=>auth('register');
  root.querySelector('#log').onclick=()=>auth('login');

  async function auth(mode){
    const login=root.querySelector('#login').value;
    const password=root.querySelector('#pass').value;
    const res=await api('/auth/'+mode,'POST',{login,password});
    if(res.ok){
      const {token}=await res.json();
      setToken(token);
      location.hash='#solver';
    } else msg.textContent=await res.text();
  }
}