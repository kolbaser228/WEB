import { api, API_BASE } from './api.js';


function renderInputTable(container, matrixA, vectorB) {
  const n = matrixA.length;
  if (n === 0) return;

  const data = matrixA.map((row, i) => [...row, '|', vectorB[i]]);
  const headers = [
    ...Array.from({ length: n }, (_, i) => i + 1),
    '|',
    'b'
  ];

  const tableDiv = document.createElement('div');
  container.appendChild(tableDiv);

  new Handsontable(tableDiv, {
    data: data,
    colHeaders: headers,
    rowHeaders: true,
    readOnly: true,
    width: 'auto',
    height: "40vh",
    renderAllRows: false,
    stretchH: 'all',
    manualColumnResize: true,
    manualRowResize: true,
    contextMenu: false,
    outsideClickDeselects: false,
    licenseKey: 'non-commercial-and-evaluation',
    cells(row, col) {
      const props = {};
      if (col === n) {
        props.renderer = (_, td) => {
          td.textContent = '|';
          td.style.textAlign = 'center';
          td.style.background = '#f3f3f3';
          return td;
        };
      }
      return props;
    }
  });
}

function renderResultTable(container, resultData) {
   const n = resultData.length;
   const headers = Array.from({ length: n }, (_, i) => `x${i + 1}`);
   const data = [resultData.map(val => parseFloat(val.toFixed(4)))];

   const tableWrapper = document.createElement('div');
   tableWrapper.style.width = '100%';
   tableWrapper.style.overflowX = 'auto';
   tableWrapper.style.border = '1px solid #ccc';
   tableWrapper.style.borderRadius = '8px';
   container.appendChild(tableWrapper);

   const tableDiv = document.createElement('div');
   tableWrapper.appendChild(tableDiv);

   new Handsontable(tableDiv, {
     data: data,
     colHeaders: headers,
     rowHeaders: false,
     readOnly: true,
     height: 'auto',
     width: '100%',
     stretchH: 'none',
     manualColumnResize: true,
     licenseKey: 'non-commercial-and-evaluation'
   });
}


export function renderJob(root, jobId){
  root.innerHTML=`<h2>Задача ${jobId}</h2>
  <div id="status">Підключення...</div>
  
  <div class="job-data-section">
    <h3>Вхідні дані:</h3>
    <div class="matrix-wrapper centered_block"> 
      <div id="input-data">(Завантаження вхідної матриці...)</div>
    </div>
  </div>

  <div id="result"></div> 
  <pre id="log"></pre>
  
  <button id="cancel" class="styled_button_run" style="display: none;">Скасувати</button>`;
  
  const log = root.querySelector('#log');
  const status = root.querySelector('#status');
  const inputDiv = root.querySelector('#input-data');
  const resultDiv = root.querySelector('#result');
  const cancelBtn = root.querySelector('#cancel');

  let isInitialDataRendered = false;
  const evt = new EventSource(API_BASE + '/progress/'+jobId);

  evt.onmessage = (e) => {
    const obj = JSON.parse(e.data);

    if (!isInitialDataRendered && obj.matrix && obj.vector) {
      inputDiv.innerHTML = '';
      renderInputTable(inputDiv, obj.matrix, obj.vector);
      isInitialDataRendered = true; 
    }

    let statusText = 'Статус: ' + obj.status;
    if (obj.progress != null) {
      statusText += ` (${obj.progress}%)`;
    }
    status.textContent = statusText;

    if (obj.status === 'running' || obj.status === 'queued') {
      cancelBtn.style.display = 'block';
    } else {
      cancelBtn.style.display = 'none';
    }

    if(obj.error) {
      log.textContent += obj.error + '\n';
    }

    if(obj.status === 'completed' && obj.result){
      resultDiv.innerHTML = '<h3>Результат:</h3>';
      renderResultTable(resultDiv, obj.result);
      evt.close();
    }

    if(['failed','cancelled'].includes(obj.status)) {
      evt.close();
    }
  };

  cancelBtn.onclick = () => api('/cancel/' + jobId, 'DELETE');
}