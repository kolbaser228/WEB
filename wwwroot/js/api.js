export const API_BASE = 'http://127.0.0.1:5006/api';
export let token = localStorage.getItem('jwt') || '';

export function setToken(t) {
  token = t;
  localStorage.setItem('jwt', t);
}

export async function api(path, method='GET', body=null) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers['Authorization'] = 'Bearer ' + token;
  const res = await fetch(API_BASE + path, {
    method, headers, body: body ? JSON.stringify(body) : undefined
  });
  if(path.includes("auth") && res.status === 401) {
    alert('Акаунт не знайдено. Будь ласка, зареєструйтесь, або увійдіть у вже існуючий акаунт.');
    location.hash = '#auth';
    throw new Error('invalid credentials');
  }
  else if(path.includes("history") && res.status === 401) {
    alert('Для перегляду історії необхідно увійти в акаунт.');
  }
  else if (res.status === 401) {
    alert('Авторизація закінчилась. Увійдіть знову.');
    location.hash = '#auth';
    throw new Error('unauthorized');
  }
  return res;
}


export function logout() {
  token = '';
  localStorage.removeItem('jwt');
}