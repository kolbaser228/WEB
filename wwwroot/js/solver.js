import { api, token } from './api.js'; 
import { getMatrix, saveMatrix, clearMatrix } from './idb-store.js';

function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

export function renderSolver(root) {
  root.innerHTML = `
    <h2 class="centered_block">Розв’язувач СЛАР методом Гауса</h2>

    <div class="matrix-controls centered_block">
        <label>Розмір n:
          <input id="n" type="number" step="1" value="3" min="1">
        </label>
        <button id="gen" class="styled_button">Створити</button>
        <button id="random" class="styled_button">Рандом</button>
        <button id="clear" class="styled_button">Очистити</button>
    </div>

    <div class="matrix-wrapper centered_block">
      <div id="matrixContainer">
        <div id="matrix"></div>
      </div>
    </div>

    <div class="matrix-actions centered_block">
      <button id="solve" class="styled_button_run">Запустити</button>
    </div>

    <div id="msg" class="centered_block"></div>`;

  const nInput = root.querySelector('#n');
  const msg = root.querySelector('#msg');
  const matrixDiv = root.querySelector('#matrix');

  const MAX_ANON_SIZE = 500;
  const MAX_USER_SIZE = 2000;

  let hot = null;
  let A = [], b = [];
  
  const debouncedSave = debounce(saveMatrix, 1500);

  function createMatrix(n, Ainit = null, binit = null) {
    A = Ainit ? Ainit.map(r => [...r]) :
      Array.from({ length: n }, (_, i) =>
        Array.from({ length: n }, (__, j) => (i === j ? 1 : 0)));
    b = binit ? [...binit] : Array(n).fill(1);

    const data = A.map((row, i) => [...row, '|', b[i]]);

    if (hot) hot.destroy();

    hot = new Handsontable(matrixDiv, {
      data,
      colHeaders: [
        ...Array.from({ length: n }, (_, i) => i + 1),
        '|',
        'b'
      ],
      rowHeaders: true,
      width: 'auto',
      height: "40vh",
      renderAllRows: false,
      stretchH: 'all',
      manualColumnResize: true,
      manualRowResize: true,
      contextMenu: true,
      outsideClickDeselects: false,
      licenseKey: 'non-commercial-and-evaluation',

      cells(row, col) {
        const props = {};
        if (col === n) {
          props.readOnly = true;
          props.renderer = (_, td) => {
            td.textContent = '|';
            td.style.textAlign = 'center';
            td.style.background = '#f3f3f3';
            return td;
          };
        } else if (col !== n + 1) {
          props.type = 'numeric';
          props.numericFormat = { pattern: '0.[000]' };
        }
        return props;
      },

      beforeKeyDown(event) {
        const col = hot.getSelectedLast()?.[1];
        if (col === undefined || col === +nInput.value) return;
        const allowedKeys = [
          'Backspace', 'Delete', 'ArrowLeft', 'ArrowRight',
          'Tab', 'Enter', 'Escape', 'Home', 'End'
        ];
        if (allowedKeys.includes(event.key)) return;
        if (!/[\d.-]/.test(event.key)) {
          event.preventDefault();
        }
        const cellValue = hot.getActiveEditor()?.TEXTAREA?.value || '';
        if (event.key === '.' && cellValue.includes('.')) {
          event.preventDefault();
        }
        if (event.key === '-' && cellValue.length > 0 && hot.getActiveEditor()?.TEXTAREA?.selectionStart !== 0) {
          event.preventDefault();
        }
      },


      beforeChange(changes) {
        if (!changes) return;
        for (let i = 0; i < changes.length; i++) {
          const [r, c, , newVal] = changes[i];
          if (c === n) continue;
          if (isNaN(parseFloat(newVal))) {
            changes[i][3] = 0;
          }
        }
      },

      afterChange(changes, source) {
        if (!changes || source === 'loadData') return;
        for (const [r, c, , val] of changes) {
          if (c < n) A[r][c] = parseFloat(val) || 0;
          else if (c === n + 1) b[r] = parseFloat(val) || 0;
        }
        saveToLocal();
      },
    });
  }

  function saveToLocal() {
    debouncedSave({ n: +nInput.value, A, b });
  }

  (async () => {
    msg.textContent = 'Завантаження збереженої матриці...';
    try {
      const saved = await getMatrix();
      if (saved) {
        nInput.value = saved.n;
        createMatrix(saved.n, saved.A, saved.b);
        msg.textContent = 'Збережену матрицю відновлено.';
      } else {
        createMatrix(+nInput.value);
        msg.textContent = '';
      }
    } catch (e) {
      console.error("Failed to load matrix from IndexedDB:", e);
      msg.textContent = 'Помилка відновлення матриці.';
      createMatrix(+nInput.value);
    }
  })();

  root.querySelector('#gen').onclick = () => {
    msg.textContent = '';
    const n = +nInput.value;

    if (token) {
      if (n > MAX_USER_SIZE) {
        msg.textContent = `Помилка: Максимальний розмір для зареєстрованих - ${MAX_USER_SIZE}x${MAX_USER_SIZE}.`;
        return; 
      }
    } else {
      if (n > MAX_ANON_SIZE) {
        msg.textContent = `Помилка: Максимальний розмір для анонімних - ${MAX_ANON_SIZE}x${MAX_ANON_SIZE}. Зареєструйтесь.`;
        return; 
      }
    }

    createMatrix(n);
    saveToLocal();
  };

  root.querySelector('#clear').onclick = () => {
    clearMatrix();
    if (hot){
       hot.destroy();
       hot = null;
    }
    msg.textContent = '';
  };

  root.querySelector('#random').onclick = () => {
    const n = +nInput.value;
    msg.textContent = '';

    if (token) {
      if (n > MAX_USER_SIZE) {
        msg.textContent = `Помилка: Максимальний розмір для зареєстрованих - ${MAX_USER_SIZE}x${MAX_USER_SIZE}.`;
        return; 
      }
    } else {
      if (n > MAX_ANON_SIZE) {
        msg.textContent = `Помилка: Максимальний розмір для анонімних - ${MAX_ANON_SIZE}x${MAX_ANON_SIZE}. Зареєструйтесь.`;
        return; 
      }
    }

    A = Array.from({ length: n }, () =>
      Array.from({ length: n }, () => +(Math.random() * 10 - 5).toFixed(2))
    );
    b = Array.from({ length: n }, () => +(Math.random() * 10 - 5).toFixed(2));
    createMatrix(n, A, b);
    saveToLocal();
  };

  root.querySelector('#solve').onclick = async () => {
    const n = +nInput.value;

    if (token) {
      if (n > MAX_USER_SIZE) {
        msg.textContent = `Помилка: Максимальний розмір для зареєстрованих - ${MAX_USER_SIZE}x${MAX_USER_SIZE}.`;
        return; 
      }
    } else {
      if (n > MAX_ANON_SIZE) {
        msg.textContent = `Помилка: Максимальний розмір для анонімних - ${MAX_ANON_SIZE}x${MAX_ANON_SIZE}. Зареєструйтесь.`;
        return; 
      }
    }

    try {
      msg.textContent = 'Обчислення...';
      const res = await api('/solve', 'POST', { n, A, b });
      if (res.ok) {
        const { jobId } = await res.json();
        location.hash = '#job=' + jobId;
        clearMatrix();
      } else {
        msg.textContent = await res.text();
      }
    } catch {
      msg.textContent = 'Помилка з’єднання з сервером.';
    }
  };
}