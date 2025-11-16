import { api } from './api.js';

export async function renderHistory(root) {
  root.innerHTML = '<h2>Історія задач</h2><div id="list">Завантаження...</div>';
  const listDiv = root.querySelector('#list');
  
  let list;
  try {
    const res = await api('/history');
    if (!res.ok) {
      listDiv.innerHTML = '<div style="text-align: center; color: red;"><b>Помилка доступу. Для перегляду історії увійдіть в систему.</b></div>';
      return;
    }
    list = await res.json();
  } catch (e) {
    listDiv.innerHTML = '<div style="text-align: center; color: red;"><b>Не вдалося завантажити історію. Перевірте з\'єднання.</b></div>';
    return;
  }
  
  if (!list.length) {
    listDiv.textContent = 'Історія порожня';
    return;
  }

  listDiv.innerHTML = '';
  listDiv.className = 'history-list';

  for (const j of list) {
    const cardLink = document.createElement('a');
    
    cardLink.href = '#job=' + j.jobId;
    cardLink.className = `job-card status-${j.status}`;
    
    const date = new Date(j.created_at).toLocaleString('uk-UA', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

    cardLink.innerHTML = `
      <div class="job-card-details">
        <div class="job-card-id">${j.jobId}</div>
        <div class="job-card-status status-${j.status}">${j.status || 'unknown'}</div>
      </div>
      <div class="job-card-date">${date}</div>
    `;
    
    listDiv.appendChild(cardLink);
  }
}