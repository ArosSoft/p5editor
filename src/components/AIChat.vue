<!-- components/AIChat.vue -->
<script setup lang="ts">
import { ref, onMounted, onUnmounted, nextTick, watch } from 'vue';
import { P5_EXAMPLES, P5_EXAMPLES_IMAGES } from '../lib/p5-examples';
import { p5functions } from '../lib/p5-reference';
import hljs from 'highlight.js/lib/common';
import 'highlight.js/styles/github.css';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';

// Импортируем worker как Vite worker
// @ts-ignore
import PDFWorker from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker&url';
pdfjsLib.GlobalWorkerOptions.workerSrc = PDFWorker;

const props = defineProps<{
  theme?: 'dark' | 'light';
  isVisible: boolean;
  code?: string;
}>();

const emit = defineEmits<{
  (e: 'update:isVisible', value: boolean): void;
  (e: 'sendMessage', message: string): void;
  (e: 'suggestCode', code: string): void;
}>();

type TabType = 'chat' | 'pdf';
const activeTab = ref<TabType>('pdf');

// PDF viewer state
const pdfCanvas = ref<HTMLCanvasElement | null>(null);
const pdfViewerElement = ref<HTMLElement | null>(null);
const pdfLoading = ref(false);
const pdfError = ref('');
const pdfPageNum = ref(1);
const pdfTotalPages = ref(0);
const pdfScale = ref(1.5);
const isPdfFullscreen = ref(false);
const pdfPageInput = ref('');
let pdfDoc: any = null;
let currentRenderTask: any = null;

/**
 * Вычисляет оптимальный масштаб PDF под размер контейнера
 */
async function calcPdfScale(): Promise<number> {
  const container = pdfCanvas.value?.parentElement;
  if (!container || !pdfDoc) return 1.5;

  // clientWidth/clientHeight включают padding, поэтому вычитаем его:
  // в полноэкранном режиме слева есть отступ под панель навигации
  const styles = window.getComputedStyle(container);
  const paddingX =
    parseFloat(styles.paddingLeft || '0') + parseFloat(styles.paddingRight || '0');
  const paddingY =
    parseFloat(styles.paddingTop || '0') + parseFloat(styles.paddingBottom || '0');

  // плюс по 20px свободного отступа от краёв области содержимого
  const containerWidth = container.clientWidth - paddingX - 40;
  const containerHeight = container.clientHeight - paddingY - 40;

  // Получаем размер первой страницы при scale=1
  const page = await pdfDoc.getPage(1);
  const viewport = page.getViewport({ scale: 1 });

  return Math.min(
    containerWidth / viewport.width,
    containerHeight / viewport.height,
    3 // максимум 3x
  );
}

// Блок результата поиска: сигнатура команды, описание и пример/картинка в markdown
type ReferenceBlock = {
  // Сигнатура команды, например "floor(n)"
  name: string;
  // Имя без параметров, например "floor" — подставляется в запрос по клику
  command: string;
  // Описание в markdown (с подсветкой совпавших слов)
  description: string;
  // Пример кода и изображение в markdown
  markdown: string;
};

// Кратко выведенная команда из списка остальных совпадений
type ReferenceCommand = {
  name: string;
  command: string;
};

type ChatMessage = {
  role: 'user' | 'assistant';
  content: string;
  // Блоки результатов справочника, которые можно убирать из вывода
  results?: ReferenceBlock[];
  // Краткий список остальных совпадений
  remaining?: ReferenceCommand[];
  // Ответ на запрос целиком можно убрать отдельной кнопкой в конце
  removable?: boolean;
};

const messages = ref<ChatMessage[]>([]);
const inputMessage = ref('');
const isTyping = ref(false);
const chatContainer = ref<HTMLElement | null>(null);
// Поле ввода запроса — нужно, чтобы вернуть в него фокус после клика по команде
const chatInput = ref<HTMLTextAreaElement | null>(null);

// Позиция прокрутки чата. Контейнер сообщений удаляется из DOM при сворачивании
// окна (v-if) и при переключении вкладок, поэтому scrollTop сбрасывается.
// Запоминаем позицию и возвращаем её, когда контейнер появляется снова.
const chatScrollTop = ref(0);

function onChatScroll() {
  if (chatContainer.value) {
    chatScrollTop.value = chatContainer.value.scrollTop;
  }
}

// Контейнер сообщений пересоздаётся при разворачивании и смене вкладки —
// восстанавливаем сохранённую позицию прокрутки.
watch(chatContainer, (el) => {
  if (!el) return;
  nextTick(() => {
    el.scrollTop = chatScrollTop.value;
    // Окно разворачивается с анимацией высоты (0.3s): возвращаем позицию
    // ещё раз после неё, чтобы прокрутка не «прыгнула» на начало.
    window.setTimeout(() => {
      if (chatContainer.value === el) {
        el.scrollTop = chatScrollTop.value;
      }
    }, 320);
  });
});

const isDragging = ref(false);
const startY = ref(0);
const startHeight = ref(560);
const chatHeight = ref(560);
const isMinimized = ref(false);
const typingInterval = ref<number | null>(null);

// Размер шрифта вывода справочника (меняется Ctrl + колесо мыши)
const MIN_CHAT_FONT_SIZE = 12;
const MAX_CHAT_FONT_SIZE = 36;
const chatFontSize = ref(20);

// Просмотр изображения из ответа в модальном окне
const previewImage = ref<{ src: string; alt: string } | null>(null);

/**
 * Ctrl + колесо над окном справочника меняет размер шрифта вывода.
 * Обычное колесо не перехватываем — им по-прежнему прокручиваются результаты.
 */
function onChatWheel(event: WheelEvent) {
  if (!event.ctrlKey && !event.metaKey) return;
  if (activeTab.value !== 'chat') return;

  // Браузер по умолчанию зумит страницу — отменяем это
  event.preventDefault();

  const delta = event.deltaY < 0 ? 1 : -1;
  chatFontSize.value = Math.min(
    MAX_CHAT_FONT_SIZE,
    Math.max(MIN_CHAT_FONT_SIZE, chatFontSize.value + delta)
  );
}

/**
 * Уменьшает картинку из ответа в 1,5 раза относительно её исходного размера.
 * Вызывается после загрузки изображения (naturalWidth уже известен).
 */
function scaleReferenceImage(img: HTMLImageElement) {
  if (!img.naturalWidth) return;
  img.style.width = `${Math.round(img.naturalWidth / 1.5)}px`;
}

/**
 * Ловит загрузку картинок внутри ответа (событие load не всплывает,
 * поэтому слушатель висит на контейнере в фазе перехвата).
 */
function onMessageImageLoad(event: Event) {
  const img = event.target as HTMLImageElement | null;
  if (!img || !img.classList.contains('reference-image')) return;
  scaleReferenceImage(img);
}

/**
 * Клик по картинке в ответе открывает её в модальном окне.
 */
function onMessageClick(event: MouseEvent) {
  const target = event.target as HTMLElement | null;
  const img = target?.closest(
    'img.reference-image'
  ) as HTMLImageElement | null;
  if (!img) return;
  openImagePreview(img.src, img.alt);
}

function openImagePreview(src: string, alt: string) {
  previewImage.value = { src, alt };
  window.addEventListener('keydown', onPreviewKeydown);
}

function closeImagePreview() {
  previewImage.value = null;
  window.removeEventListener('keydown', onPreviewKeydown);
}

function onPreviewKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    closeImagePreview();
  }
}

// Orientation state: 'landscape' (16:9) or 'portrait' (9:16)
type OrientationType = 'landscape' | 'portrait';
const orientation = ref<OrientationType>('landscape');
const chatWidth = ref(780);

// Временная заглушка - API отключено
// const DEEPSEEK_API_KEY = 'sk-de29f369b0f44d0081ec017c27daae20'
// const DEEPSEEK_API_URL = 'https://api.deepseek.com/v1/chat/completions'

onMounted(() => {
  if (messages.value.length === 0) {
    messages.value.push({
      role: 'assistant',
      content:
        '👋 Привет! Я p5.js помощник. Введите ключевое слово (например, "circle", "rect", "color"), и я найду информацию в справочнике p5.js!',
    });
  }
});

watch(
  messages,
  () => {
    nextTick(() => {
      if (chatContainer.value) {
        chatContainer.value.scrollTop = chatContainer.value.scrollHeight;
      }
    });
  },
  { deep: true }
);

function closeChat() {
  emit('update:isVisible', false);
}

function toggleMinimize() {
  // Запоминаем позицию прокрутки, пока тело чата ещё в DOM
  if (!isMinimized.value) {
    onChatScroll();
  }

  isMinimized.value = !isMinimized.value;

  // Перерисовываем PDF при разворачивании
  if (!isMinimized.value && activeTab.value === 'pdf' && pdfDoc) {
    nextTick(() => {
      renderPDFPage(pdfPageNum.value);
    });
  }
}

function toggleOrientation() {
  orientation.value =
    orientation.value === 'landscape' ? 'portrait' : 'landscape';
  // 16:9 = 780x450, 9:16 = 600x650
  const isLandscape = orientation.value === 'landscape';
  chatWidth.value = isLandscape ? 780 : 600;
  chatHeight.value = isLandscape ? 450 : 650;

  // Перерисовываем PDF при изменении размеров
  if (activeTab.value === 'pdf' && pdfDoc) {
    nextTick(() => {
      renderPDFPage(pdfPageNum.value);
    });
  }
}

/**
 * Сколько результатов показывать полностью (с примером и картинкой).
 * Остальные найденные команды выводятся кратко одной строкой.
 */
const FULL_RESULTS_COUNT = 2;

/**
 * Результат поиска по справочнику: либо обычный текст (ничего не найдено),
 * либо шапка + отдельные блоки совпадений + краткий список остальных.
 */
type ReferenceResponse =
  | { kind: 'text'; content: string }
  | {
      kind: 'results';
      header: string;
      results: ReferenceBlock[];
      remaining: ReferenceCommand[] | null;
    };

/**
 * Поиск информации в справочнике p5.js
 * @param query - любой текст для поиска
 * @returns найденная информация или сообщение об отсутствии результатов
 */
function searchInReference(query: string): ReferenceResponse {
  const normalizedQuery = query.toLowerCase().trim();

  // Разбиваем запрос на отдельные слова для поиска
  const queryWords = normalizedQuery
    .split(/\s+/)
    .filter((word) => word.length > 0);

    // Поиск функций по любому тексту в имени ИЛИ описании
  const matchedFunctions = p5functions
    .map((fn) => {
      const fnNameClean = fn.name.split('(')[0] || '';
      const fnNameLower = fnNameClean.toLowerCase();
      const fnFullLower = fn.name.toLowerCase();
      const fnDescLower = fn.description.toLowerCase();

      // Подсчёт релевантности: сколько слов из запроса найдено
      let relevanceScore = 0;
      let matchedWords: string[] = [];

      queryWords.forEach((word) => {
        const exactNameMatch = fnNameLower === word;
        const nameMatch = fnNameLower.includes(word);
        const signatureMatch = fnFullLower.includes(word);
        const descMatch = fnDescLower.includes(word);

        if (exactNameMatch) {
          relevanceScore += 10; // Точное совпадение имени
          matchedWords.push(word);
        } else if (nameMatch) {
          relevanceScore += 5; // Совпадение в имени
          matchedWords.push(word);
        } else if (signatureMatch) {
          relevanceScore += 4; // Совпадение в сигнатуре (например, параметр fps)
          matchedWords.push(word);
        } else if (descMatch) {
          relevanceScore += 2; // Совпадение в описании
          matchedWords.push(word);
        }
      });

      return {
        ...fn,
        relevanceScore,
        matchedWords,
      };
    })
    .filter((fn) => fn.relevanceScore > 0)
    .sort((a, b) => b.relevanceScore - a.relevanceScore); // Сортируем по релевантности

  if (matchedFunctions.length === 0) {
    return {
      kind: 'text',
      content: `❌ По запросу "${query}" ничего не найдено.\n\nПопробуйте ввести любой текст, и я найду команды p5.js, в описании которых он встречается (например, "цвет", "рисует", "случайное", "вектор" и т.д.)`,
    };
  }

  // Формирование шапки ответа
  const header =
    `📚 **Найдено упоминаний: ${matchedFunctions.length}**\n` +
    `🔍 **Запрос:** "${query}"`;

  // Первые FULL_RESULTS_COUNT результатов выводим полностью, каждый отдельным блоком
  // (чтобы у каждого была своя кнопка «убрать»)
  const results: ReferenceBlock[] = matchedFunctions
    .slice(0, FULL_RESULTS_COUNT)
    .map((fn) => {
      const fnNameClean = fn.name.split('(')[0] || '';

      // Описание с подсветкой совпавших слов (защищая markdown-картинки и блоки кода)
      const description = protectAndHighlight(fn.description, fn.matchedWords);

      // Пример и изображение выводим отдельно от имени команды: имя — кликабельная
      // кнопка, которая подставляет команду в запрос
      let markdown = '';
      const example = P5_EXAMPLES[fnNameClean as keyof typeof P5_EXAMPLES];
      if (example) {
        markdown += `\`\`\`javascript\n${example}\n\`\`\`\n`;
      }
      const imageName =
        P5_EXAMPLES_IMAGES[fnNameClean as keyof typeof P5_EXAMPLES_IMAGES];
      if (imageName) {
        markdown += `![${fnNameClean}](images/${imageName})\n`;
      }

      return {
        name: fn.name,
        command: fnNameClean,
        description,
        markdown,
      };
    });

  // Остальные результаты - кратко: имя каждой команды тоже кликабельно
  const remaining: ReferenceCommand[] | null =
    matchedFunctions.length > FULL_RESULTS_COUNT
      ? matchedFunctions.slice(FULL_RESULTS_COUNT).map((fn) => ({
          name: fn.name,
          command: fn.name.split('(')[0] || '',
        }))
      : null;

  return { kind: 'results', header, results, remaining };
}

/**
 * Убирает блок результата из вывода сообщения.
 * @param message - сообщение ассистента с результатами
 * @param index - индекс блока в массиве results
 */
function removeResult(message: ChatMessage, index: number) {
  message.results?.splice(index, 1);
}

/**
 * Убирает из вывода весь ответ на запрос (всё сообщение ассистента).
 * @param message - сообщение, которое нужно убрать
 */
function removeMessage(message: ChatMessage) {
  const index = messages.value.indexOf(message);
  if (index !== -1) {
    messages.value.splice(index, 1);
  }
}

/**
 * Подставляет команду в поле запроса при клике по её имени в результатах поиска.
 * Если в поле уже что-то введено, команда добавляется через пробел (без дублей).
 * @param command - имя команды без параметров, например "floor"
 */
function insertCommand(command: string) {
  const name = (command.split('(')[0] ?? '').trim();
  if (!name) return;

  const current = inputMessage.value.trim();
  const words = current ? current.split(/\s+/) : [];
  const alreadyAdded = words.some(
    (word) => word.toLowerCase() === name.toLowerCase()
  );

  if (!alreadyAdded) {
    inputMessage.value = current ? `${current} ${name}` : name;
  }

  // Возвращаем фокус в поле и ставим курсор в конец
  nextTick(() => {
    if (!chatInput.value) return;
    chatInput.value.focus();
    const end = chatInput.value.value.length;
    chatInput.value.setSelectionRange(end, end);
  });
}

/**
 * Парсинг Markdown в HTML
 */
/**
 * Подсвечивает совпавшие слова, не затрагивая содержимое markdown-картинок
 * и блоков кода (чтобы не ломать пути к файлам и примеры).
 */
function protectAndHighlight(description: string, matchedWords: string[]): string {
  const protectedParts: string[] = [];
  let text = description
    .replace(/!\[[^\]]*\]\([^)]*\)/g, (m) => {
      protectedParts.push(m);
      return `@@P${protectedParts.length - 1}@@`;
    })
    .replace(/```[\s\S]*?```/g, (m) => {
      protectedParts.push(m);
      return `@@P${protectedParts.length - 1}@@`;
    });

  matchedWords.forEach((word) => {
    const regex = new RegExp(`(${word})`, 'gi');
    text = text.replace(regex, '**$1**');
  });

  return text.replace(/@@P(\d+)@@/g, (_m, i) => protectedParts[Number(i)] ?? _m);
}

function parseMarkdown(text: string): string {
  let html = text
    // Экранирование HTML
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    // Блоки кода с подсветкой синтаксиса
    .replace(/```(\w+)\n([\s\S]*?)```/g, (_match, lang, code) => {
      const trimmedCode = code.trim();
      let highlightedCode = trimmedCode;
      try {
        const result = hljs.highlight(trimmedCode, {
          language: lang || 'javascript',
        });
        highlightedCode = result.value;
      } catch (e) {
        // Если язык не поддерживается, используем базовую подсветку
        try {
          const result = hljs.highlightAuto(trimmedCode);
          highlightedCode = result.value;
        } catch (e2) {
          // Оставляем как есть
        }
      }
      return `<pre><code class="hljs language-${lang} theme-${props.theme}">${highlightedCode}</code></pre>`;
    })
    // Жирный текст
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    // Курсив
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    // Изображения (класс нужен для масштабирования и клика по картинке)
    .replace(
      /!\[(.*?)\]\((.*?)\)/g,
      '<img class="reference-image" src="$2" alt="$1">'
    )
    // Заголовки
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^# (.+)$/gm, '<h1>$1</h1>')
    // Разделитель
    .replace(/^---$/gm, '<hr>')
    // Переносы строк
    .replace(/\n/g, '<br>');

  return html;
}

/**
 * Эффект печатающей машинки для вывода текста
 */
function typeWriterEffect(
  text: string,
  messageIndex: number,
  speed: number = 10
): Promise<void> {
  return new Promise((resolve) => {
    let index = 0;
    const message = messages.value[messageIndex];
    if (!message) {
      resolve();
      return;
    }
    message.content = '';

    typingInterval.value = window.setInterval(() => {
      if (index < text.length) {
        // Добавляем по одному символу
        const msg = messages.value[messageIndex];
        if (msg) {
          msg.content = text.substring(0, index + 1);
        }
        index++;

        // Прокручиваем вниз при каждом символе
        nextTick(() => {
          if (chatContainer.value) {
            chatContainer.value.scrollTop = chatContainer.value.scrollHeight;
          }
        });
      } else {
        // Завершаем печать
        if (typingInterval.value) {
          clearInterval(typingInterval.value);
          typingInterval.value = null;
        }
        resolve();
      }
    }, speed);
  });
}

async function sendMessage() {
  if (!inputMessage.value.trim()) return;

  const userMessage = inputMessage.value;

  messages.value.push({
    role: 'user',
    content: userMessage,
  });

  inputMessage.value = '';
  isTyping.value = true;

  try {
    // Используем локальный поиск вместо API
    const response = searchInReference(userMessage);

    // Создаём пустое сообщение для ассистента
    const assistantMessageIndex = messages.value.length;
    messages.value.push({
      role: 'assistant',
      content: '',
      // Ответ на запрос целиком можно убрать
      removable: true,
    });

    if (response.kind === 'text') {
      // Запускаем эффект печатающей машинки
      await typeWriterEffect(response.content, assistantMessageIndex, 8);
    } else {
      // Печатаем шапку, затем добавляем блоки результатов с кнопками «убрать»
      await typeWriterEffect(response.header, assistantMessageIndex, 8);

      const assistantMessage = messages.value[assistantMessageIndex];
      if (assistantMessage) {
        assistantMessage.results = response.results;
        if (response.remaining) {
          assistantMessage.remaining = response.remaining;
        }
      }
    }

    emit('sendMessage', userMessage);
  } catch (error) {
    console.error('Error sending message:', error);
    messages.value.push({
      role: 'assistant',
      content: '😵 Произошла ошибка. Пожалуйста, попробуй еще раз.',
    });
  } finally {
    isTyping.value = false;
    if (typingInterval.value) {
      clearInterval(typingInterval.value);
      typingInterval.value = null;
    }
  }
}

function startResize(e: MouseEvent) {
  isDragging.value = true;
  startY.value = e.clientY;
  startHeight.value = chatHeight.value;
  document.body.style.cursor = 'row-resize';
  document.body.style.userSelect = 'none';
}

function onResize(e: MouseEvent) {
  if (!isDragging.value) return;

  const deltaY = startY.value - e.clientY;
  const newHeight = Math.min(
    Math.max(300, startHeight.value + deltaY),
    window.innerHeight * 0.8
  );
  chatHeight.value = newHeight;
}

function stopResize() {
  isDragging.value = false;
  document.body.style.cursor = '';
  document.body.style.userSelect = '';
}

onMounted(() => {
  window.addEventListener('mousemove', onResize);
  window.addEventListener('mouseup', stopResize);
});

onUnmounted(() => {
  window.removeEventListener('mousemove', onResize);
  window.removeEventListener('mouseup', stopResize);
  window.removeEventListener('keydown', onPreviewKeydown);
  // Очищаем интервал печатающей машинки
  if (typingInterval.value) {
    clearInterval(typingInterval.value);
    typingInterval.value = null;
  }
  // Снимаем слушатели полноэкранного режима и выходим из него: иначе браузер
  // остался бы в fullscreen после закрытия справочника
  detachFullscreenListeners();
  if (isPdfFullscreen.value) {
    void exitNativeFullscreen();
  }
  // Отменяем текущий рендер PDF
  if (currentRenderTask) {
    try {
      currentRenderTask.cancel();
    } catch (e) {
      // Игнорируем
    }
    currentRenderTask = null;
  }
});

function handleKeyDown(e: KeyboardEvent) {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
}

function onDrop(event: DragEvent) {
  event.preventDefault();
  const text = event.dataTransfer?.getData('text/plain');
  if (text) inputMessage.value = text;
}

// PDF Viewer функции
async function loadPDF() {
  pdfLoading.value = true;
  pdfError.value = '';

  try {
    // Путь к PDF файлу (из папки public)
    const pdfUrl = '/p5editor/p5/coding_course.pdf';

    const loadingTask = pdfjsLib.getDocument(pdfUrl);
    pdfDoc = await loadingTask.promise;

    pdfTotalPages.value = pdfDoc.numPages;
    pdfPageNum.value = 1;
    pdfPageInput.value = '1';

    // Вычисляем начальный масштаб под контейнер
    await nextTick();
    const initialScale = await calcPdfScale();
    pdfScale.value = initialScale;

    await renderPDFPage(1);
  } catch (error: any) {
    console.error('Error loading PDF:', error);
    pdfError.value = `Ошибка загрузки PDF: ${error.message || 'неизвестная ошибка'}`;
  } finally {
    pdfLoading.value = false;
  }
}

async function renderPDFPage(pageNum: number) {
  if (!pdfDoc) return;

  // Отменяем предыдущий рендер, если он ещё идёт
  if (currentRenderTask) {
    try {
      currentRenderTask.cancel();
    } catch (e) {
      // Игнорируем ошибки отмены
    }
    currentRenderTask = null;
  }

  try {
    const page = await pdfDoc.getPage(pageNum);
    const viewport = page.getViewport({ scale: pdfScale.value });

    const canvas = pdfCanvas.value;
    if (!canvas) return;

    const context = canvas.getContext('2d');
    if (!context) return;

    canvas.height = viewport.height;
    canvas.width = viewport.width;

    const renderContext = {
      canvasContext: context,
      viewport: viewport,
    };

    const task = page.render(renderContext);
    currentRenderTask = task;
    await task.promise;
    currentRenderTask = null;
  } catch (error: any) {
    // Игнорируем ошибки отмены рендера
    if (error?.name === 'RenderingCancelledException') return;

    console.error('Error rendering PDF page:', error);
    pdfError.value = `Ошибка отображения страницы: ${error.message || 'неизвестная ошибка'}`;
  }
}

function pdfPrevPage() {
  if (pdfPageNum.value > 1) {
    pdfPageNum.value--;
    pdfPageInput.value = String(pdfPageNum.value);
    renderPDFPage(pdfPageNum.value);
  }
}

function pdfNextPage() {
  if (pdfPageNum.value < pdfTotalPages.value) {
    pdfPageNum.value++;
    pdfPageInput.value = String(pdfPageNum.value);
    renderPDFPage(pdfPageNum.value);
  }
}

function pdfGoToPage() {
  const pageNum = parseInt(pdfPageInput.value, 10);
  if (!isNaN(pageNum) && pageNum >= 1 && pageNum <= pdfTotalPages.value) {
    pdfPageNum.value = pageNum;
    renderPDFPage(pageNum);
  } else {
    // Сбросить ввод к текущей странице
    pdfPageInput.value = String(pdfPageNum.value);
  }
}

// --- Полноэкранный режим справочника ---

type FullscreenElementLike = HTMLElement & {
  webkitRequestFullscreen?: () => Promise<void> | void;
};

type FullscreenDocumentLike = Document & {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};

/**
 * Элемент, который сейчас находится в полноэкранном режиме браузера.
 * Учитываем webkit-префикс для старых Safari.
 */
function nativeFullscreenElement(): Element | null {
  const doc = document as FullscreenDocumentLike;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

/**
 * Включает настоящий полноэкранный режим браузера — без интерфейса браузера и системы.
 * @returns true, если режим удалось включить
 */
async function requestNativeFullscreen(): Promise<boolean> {
  const element = pdfViewerElement.value as FullscreenElementLike | null;
  if (!element || nativeFullscreenElement()) return false;

  try {
    if (typeof element.requestFullscreen === 'function') {
      await element.requestFullscreen();
      return true;
    }
    if (typeof element.webkitRequestFullscreen === 'function') {
      await element.webkitRequestFullscreen();
      return true;
    }
  } catch (error) {
    // Например, браузер не дал разрешение или запрос ушёл без действия пользователя.
    // Тогда остаёмся в CSS-режиме на весь viewport — вёрстка та же, без интерфейса браузера.
    console.warn('[AIChat] Полноэкранный режим браузера недоступен:', error);
  }

  return false;
}

async function exitNativeFullscreen() {
  if (!nativeFullscreenElement()) return;

  const doc = document as FullscreenDocumentLike;

  try {
    if (typeof doc.exitFullscreen === 'function') {
      await doc.exitFullscreen();
    } else if (typeof doc.webkitExitFullscreen === 'function') {
      await doc.webkitExitFullscreen();
    }
  } catch (error) {
    console.warn('[AIChat] Не удалось выйти из полноэкранного режима:', error);
  }
}

function handleFullscreenChange() {
  if (nativeFullscreenElement()) {
    // Вошли в полноэкранный режим браузера: интерфейс браузера и системы скрыт,
    // высота окна стала больше — пересчитываем масштаб страницы
    if (isPdfFullscreen.value && pdfDoc) {
      nextTick(async () => {
        pdfScale.value = await calcPdfScale();
        renderPDFPage(pdfPageNum.value);
      });
    }
    return;
  }

  // Вышли из полноэкранного режима (Esc, F11, системная кнопка браузера) —
  // синхронизируем состояние справочника
  exitPdfFullscreen();
}

/**
 * Esc закрывает полноэкранный режим. В native fullscreen браузер выходит сам
 * (состояние синхронизирует handleFullscreenChange), а здесь закрывается
 * CSS-режим для браузеров, где полноэкранное API недоступно.
 */
function handleFullscreenKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return;
  exitPdfFullscreen();
}

function attachFullscreenListeners() {
  document.addEventListener('fullscreenchange', handleFullscreenChange);
  window.addEventListener('keydown', handleFullscreenKeydown);
}

function detachFullscreenListeners() {
  document.removeEventListener('fullscreenchange', handleFullscreenChange);
  window.removeEventListener('keydown', handleFullscreenKeydown);
}

async function togglePdfFullscreen() {
  if (isPdfFullscreen.value) {
    await exitPdfFullscreen();
    return;
  }

  isPdfFullscreen.value = true;
  attachFullscreenListeners();

  // Ждём применения CSS и layout: вьюер переезжает в body через Teleport
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve, 50));

  // Запрашиваем настоящий fullscreen браузера (без интерфейса браузера и системы)
  const native = await requestNativeFullscreen();

  if (!native) {
    // Полноэкранное API недоступно — остаёмся в CSS-режиме:
    // считаем масштаб и перерисовываем страницу здесь
    pdfScale.value = await calcPdfScale();
    renderPDFPage(pdfPageNum.value);
  }
  // При native-режиме масштаб пересчитает handleFullscreenChange,
  // когда окно уже получит размер экрана
}

/**
 * Полноэкранный режим держим только пока открыта вкладка PDF и само окно чата:
 * иначе после закрытия панели PDF оставался бы висеть поверх интерфейса
 */
async function exitPdfFullscreen() {
  if (!isPdfFullscreen.value) return;

  await exitNativeFullscreen();
  detachFullscreenListeners();

  isPdfFullscreen.value = false;
  pdfScale.value = 1.5;

  if (props.isVisible && activeTab.value === 'pdf') {
    nextTick(() => {
      renderPDFPage(pdfPageNum.value);
    });
  }
}

watch([() => props.isVisible, activeTab], ([isVisible, tab]) => {
  if (isVisible && tab === 'pdf') return;
  exitPdfFullscreen();
});

// Загружаем PDF при переключении на вкладку
watch(activeTab, (newTab) => {
  if (newTab === 'pdf' && !pdfDoc) {
    loadPDF();
  } else if (newTab === 'pdf' && pdfDoc) {
    // Перерисовываем при переключении обратно на PDF
    nextTick(() => {
      renderPDFPage(pdfPageNum.value);
    });
  }
});

// Перерисовываем PDF при повторном открытии панели
watch(
  () => props.isVisible,
  (isVisible) => {
    if (!isVisible || activeTab.value !== 'pdf') return;

    if (!pdfDoc) {
      loadPDF();
      return;
    }

    nextTick(() => {
      renderPDFPage(pdfPageNum.value);
    });
  }
);
</script>

<template>
  <Teleport to="body">
    <!-- Плавающая кнопка ИИ -->
    <button
      class="ai-float-button"
      :class="[`theme-${props.theme}`, { hidden: isVisible }]"
      @click="emit('update:isVisible', true)"
      :title="isVisible ? '' : 'Открыть Deepseek AI'"
    >
      <span class="ai-icon">🤖</span>
      <span class="ai-pulse"></span>
    </button>

    <!-- Окно чата (немодальное) -->
    <div
      v-if="isVisible"
      class="ai-chat-overlay non-modal"
      :class="`theme-${props.theme}`"
    >
      <div
        class="ai-chat-window"
        :class="{ minimized: isMinimized }"
        @wheel="onChatWheel"
        :style="{
          width:
            orientation === 'landscape'
              ? `min(${chatWidth}px, calc(100vw - 60px))`
              : `min(${chatWidth}px, calc(100vw - 40px))`,
          height: isMinimized ? '60px' : chatHeight + 'px',
        }"
      >
        <!-- Заголовок -->
        <div class="chat-header unified-header">
          <!-- Вкладки-кнопки -->
          <div class="header-tabs">
            <button
              class="header-tab-btn"
              :class="{ active: activeTab === 'chat' }"
              @click="activeTab = 'chat'"
              title="Справочник по командам"
            >
              Справочник по командам
            </button>
            <button
              class="header-tab-btn"
              :class="{ active: activeTab === 'pdf' }"
              @click="activeTab = 'pdf'"
              title="Книга"
            >
              Книга
            </button>
          </div>

          <!-- Навигация PDF (показывается только на вкладке PDF) -->
          <div
            v-if="activeTab === 'pdf' && !isMinimized"
            class="pdf-nav-inline"
          >
            <button
              class="header-nav-btn"
              @click="pdfPrevPage"
              :disabled="pdfPageNum <= 1"
              title="Предыдущая страница"
            >
              ◀
            </button>
            <input
              v-model="pdfPageInput"
              @keydown.enter="pdfGoToPage"
              @blur="pdfGoToPage"
              class="header-page-input"
              type="text"
              :placeholder="String(pdfPageNum)"
              size="3"
            />
            <span class="header-page-separator"
              >/ {{ pdfTotalPages || '—' }}</span
            >
            <button
              class="header-nav-btn"
              @click="pdfNextPage"
              :disabled="pdfPageNum >= pdfTotalPages"
              title="Следующая страница"
            >
              ▶
            </button>
            <button
              class="header-nav-btn fullscreen-btn"
              @click="togglePdfFullscreen"
              :title="
                isPdfFullscreen
                  ? 'Выйти из полноэкранного режима (Esc)'
                  : 'Во весь экран'
              "
            >
              {{ isPdfFullscreen ? '⊡' : '⛶' }}
            </button>
          </div>

          <!-- Кнопка ориентации -->
          <button
            class="header-orientation-btn"
            @click="toggleOrientation"
            :title="
              orientation === 'landscape'
                ? 'Вертикальная ориентация (9:16)'
                : 'Горизонтальная ориентация (16:9)'
            "
          >
            {{ orientation === 'landscape' ? '📱' : '💻' }}
          </button>

          <!-- Управление окном -->
          <div class="header-controls">
            <button
              class="control-btn"
              @click="toggleMinimize"
              :title="isMinimized ? 'Развернуть' : 'Свернуть'"
            >
              {{ isMinimized ? '□' : '−' }}
            </button>
            <button
              class="control-btn close"
              @click="closeChat"
              title="Закрыть"
            >
              ✕
            </button>
          </div>
        </div>

        <!-- Тело чата -->
        <template v-if="!isMinimized">
          <!-- Ручка изменения размера -->
          <div
            class="chat-resize-handle"
            @mousedown="startResize"
            :class="{ dragging: isDragging }"
          >
            <div class="handle-dots">⋯</div>
          </div>

          <!-- Вкладка чата -->
          <template v-if="activeTab === 'chat'">
            <!-- Сообщения -->
            <div
              class="chat-messages"
              ref="chatContainer"
              @scroll="onChatScroll"
              @click="onMessageClick"
              @load.capture="onMessageImageLoad"
            >
              <div
                v-for="(msg, index) in messages"
                :key="index"
                class="message"
                :class="msg.role"
              >
                <div class="message-avatar">
                  {{ msg.role === 'user' ? '👤' : '🤖' }}
                </div>
                <div class="message-content">
                  <div class="message-text">
                    <div v-html="parseMarkdown(msg.content)"></div>

                    <!-- Блоки результатов справочника: у каждого своя кнопка «убрать» -->
                    <div
                      v-for="(result, resultIndex) in msg.results || []"
                      :key="resultIndex"
                      class="reference-result"
                    >
                      <div class="reference-result-summary">
                        <button
                          type="button"
                          class="command-link"
                          :title="`Подставить «${result.command}» в запрос`"
                          @click="insertCommand(result.command)"
                        >
                          {{ result.name }}
                        </button>
                        <span class="reference-result-dash">—</span>
                        <span
                          class="reference-result-description"
                          v-html="parseMarkdown(result.description)"
                        ></span>
                      </div>
                      <div
                        v-if="result.markdown"
                        v-html="parseMarkdown(result.markdown)"
                      ></div>
                      <button
                        type="button"
                        class="remove-result-btn"
                        title="Убрать этот блок из вывода"
                        @click="removeResult(msg, resultIndex)"
                      >
                        убрать
                      </button>
                    </div>

                    <!-- Краткий список остальных совпадений: имена тоже кликабельны -->
                    <div
                      v-if="msg.remaining?.length"
                      class="reference-remaining"
                    >
                      <strong>И ещё {{ msg.remaining.length }}:&nbsp;</strong>
                      <template
                        v-for="(cmd, cmdIndex) in msg.remaining"
                        :key="cmd.name"
                      >
                        <button
                          type="button"
                          class="command-link command-link-inline"
                          :title="`Подставить «${cmd.command}» в запрос`"
                          @click="insertCommand(cmd.command)"
                        >
                          {{ cmd.name }}</button
                        ><span v-if="cmdIndex < msg.remaining.length - 1"
                          >,
                        </span>
                      </template>
                    </div>

                    <!-- Убрать весь ответ на запрос -->
                    <button
                      v-if="msg.removable"
                      type="button"
                      class="remove-result-btn remove-message-btn"
                      title="Убрать весь ответ на запрос"
                      @click="removeMessage(msg)"
                    >
                      убрать
                    </button>
                  </div>
                  <div class="message-time">
                    {{ new Date().toLocaleTimeString() }}
                  </div>
                </div>
              </div>

              <!-- Индикатор печатания -->
              <div v-if="isTyping" class="message assistant typing">
                <div class="message-avatar">🤖</div>
                <div class="message-content">
                  <div class="typing-indicator">
                    <span></span>
                    <span></span>
                    <span></span>
                  </div>
                </div>
              </div>
            </div>

            <!-- Поле ввода (без кнопок под ним) -->
            <div class="chat-input-area" @dragover.prevent @drop="onDrop">
              <textarea
                ref="chatInput"
                v-model="inputMessage"
                @keydown="handleKeyDown"
                placeholder="Введите любое слово (например, circle, rect, цвет)"
                rows="1"
              ></textarea>
              <button
                class="send-btn"
                @click="sendMessage"
                :disabled="!inputMessage.trim() || isTyping"
              >
                📤
              </button>
            </div>
          </template>

          <!-- Вкладка PDF -->
          <template v-if="activeTab === 'pdf'">
            <!-- В полноэкранном режиме вьюер выносится прямо в body: внутри окна чата
                 он заперт в stacking context оверлея (z-index) и не может быть
                 поверх остальных элементов интерфейса -->
            <Teleport to="body" :disabled="!isPdfFullscreen">
              <div
                ref="pdfViewerElement"
                class="pdf-viewer"
                :class="{ fullscreen: isPdfFullscreen }"
              >
                <!-- Боковая панель навигации (видна только в полноэкранном режиме) -->
                <div v-if="isPdfFullscreen" class="pdf-side-nav">
                  <button
                    class="side-nav-btn"
                    @click="pdfPrevPage"
                    :disabled="pdfPageNum <= 1"
                    title="Предыдущая страница"
                  >
                    ◀
                  </button>
                  <input
                    v-model="pdfPageInput"
                    @keydown.enter="pdfGoToPage"
                    @blur="pdfGoToPage"
                    class="side-page-input"
                    type="text"
                    :placeholder="String(pdfPageNum)"
                    size="3"
                  />
                  <button
                    class="side-nav-btn"
                    @click="pdfNextPage"
                    :disabled="pdfPageNum >= pdfTotalPages"
                    title="Следующая страница"
                  >
                    ▶
                  </button>
                  <button
                    class="side-nav-btn fullscreen-exit-btn"
                    @click="togglePdfFullscreen"
                    title="Выйти из полноэкранного режима (Esc)"
                  >
                    ⊡
                  </button>
                </div>

                <!-- Canvas для PDF -->
                <div class="pdf-canvas-container">
                  <canvas ref="pdfCanvas" class="pdf-canvas"></canvas>
                  <div v-if="pdfLoading" class="pdf-loading">Загрузка PDF...</div>
                  <div v-if="pdfError" class="pdf-error">{{ pdfError }}</div>
                </div>
              </div>
            </Teleport>
          </template>
        </template>
      </div>
    </div>

    <!-- Модальное окно просмотра изображения из ответа -->
    <div
      v-if="previewImage"
      class="image-preview-overlay"
      @click.self="closeImagePreview"
    >
      <div class="image-preview-window">
        <button
          type="button"
          class="image-preview-close"
          title="Закрыть (Esc)"
          @click="closeImagePreview"
        >
          ✕
        </button>
        <img :src="previewImage.src" :alt="previewImage.alt" />
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
/* Плавающая кнопка */
.ai-float-button {
  position: fixed;
  bottom: 30px;
  right: 30px;
  width: 60px;
  height: 60px;
  border-radius: 30px;
  background: linear-gradient(135deg, #646cff, #9089fc);
  border: none;
  cursor: pointer;
  display: none; /* Скрыто, но не удалено */
  align-items: center;
  justify-content: center;
  box-shadow: 0 4px 20px rgba(100, 108, 255, 0.4);
  transition: all 0.3s ease;
  z-index: 9998;
}

.ai-float-button.hidden {
  transform: scale(0);
  opacity: 0;
  pointer-events: none;
}

.ai-float-button:hover {
  transform: scale(1.1) rotate(5deg);
  box-shadow: 0 6px 25px rgba(100, 108, 255, 0.6);
}

.ai-icon {
  font-size: 28px;
  animation: pulse 2s infinite;
}

.ai-pulse {
  position: absolute;
  width: 100%;
  height: 100%;
  border-radius: 30px;
  background: rgba(100, 108, 255, 0.4);
  animation: pulse-ring 2s infinite;
}

/* Оверлей чата - БЕЗ РАЗМЫТИЯ.
   z-index намеренно ниже модальных окон (1000+) и верхней панели с меню
   пользователя (10000): в обычном режиме окно не должно их перекрывать,
   а выше панелей редактора (холст, примеры, палитра - до 100). */
.ai-chat-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: transparent;
  display: flex;
  align-items: flex-end;
  justify-content: flex-end;
  padding: 20px;
  z-index: 800;
  animation: fadeIn 0.2s ease;
}

/* Немодальный оверлей - пропускает клики */
.ai-chat-overlay.non-modal {
  pointer-events: none;
}

.ai-chat-overlay.non-modal .ai-chat-window {
  pointer-events: auto;
}

/* Окно чата */
.ai-chat-window {
  width: v-bind(chatWidth + 'px');
  background: v-bind('props.theme === "dark" ? "#1e1e1e" : "#ffffff"');
  border-radius: 16px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.4);
  border: 1px solid
    v-bind(
      'props.theme === "dark" ? "rgba(255, 255, 255, 0.1)" : "rgba(0, 0, 0, 0.1)"'
    );
  transition:
    width 0.3s ease,
    height 0.3s ease;
  position: relative;
}

/* Заголовок */
.chat-header {
  padding: 0;
  background: v-bind(
    'props.theme === "dark" ? "rgba(100, 108, 255, 0.1)" : "rgba(100, 108, 255, 0.05)"'
  );
  border-bottom: 1px solid
    v-bind(
      'props.theme === "dark" ? "rgba(255, 255, 255, 0.1)" : "rgba(0, 0, 0, 0.1)"'
    );
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  cursor: move;
  flex-wrap: nowrap;
}

.unified-header {
  padding: 8px 12px;
}

.header-tabs {
  display: flex;
  gap: 4px;
  flex-shrink: 0;
}

.header-tab-btn {
  padding: 8px 16px;
  background: transparent;
  border: 1px solid
    v-bind(
      'props.theme === "dark" ? "rgba(255, 255, 255, 0.15)" : "rgba(0, 0, 0, 0.15)"'
    );
  border-radius: 6px;
  color: v-bind(
    'props.theme === "dark" ? "rgba(255, 255, 255, 0.7)" : "rgba(0, 0, 0, 0.7)"'
  );
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
  white-space: nowrap;
}

.header-tab-btn:hover {
  background: v-bind(
    'props.theme === "dark" ? "rgba(100, 108, 255, 0.15)" : "rgba(100, 108, 255, 0.1)"'
  );
  border-color: #646cff;
  color: #646cff;
}

.header-tab-btn.active {
  background: rgba(100, 108, 255, 0.3);
  border-color: #646cff;
  color: white;
}

/* Навигация PDF в заголовке */
.pdf-nav-inline {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.header-nav-btn {
  width: 28px;
  height: 28px;
  border-radius: 4px;
  border: 1px solid
    v-bind(
      'props.theme === "dark" ? "rgba(255, 255, 255, 0.2)" : "rgba(0, 0, 0, 0.2)"'
    );
  background: v-bind(
    'props.theme === "dark" ? "rgba(255, 255, 255, 0.1)" : "rgba(0, 0, 0, 0.05)"'
  );
  color: v-bind('props.theme === "dark" ? "white" : "#333"');
  cursor: pointer;
  font-size: 12px;
  transition: all 0.2s;
  display: flex;
  align-items: center;
  justify-content: center;
}

.header-nav-btn:hover:not(:disabled) {
  background: rgba(100, 108, 255, 0.3);
  border-color: #646cff;
}

.header-nav-btn:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}

.header-page-info {
  font-size: 12px;
  color: v-bind('props.theme === "dark" ? "white" : "#333"');
  font-weight: 500;
  min-width: 70px;
  text-align: center;
}

.header-page-input {
  width: 40px;
  height: 28px;
  text-align: center;
  background: v-bind(
    'props.theme === "dark" ? "rgba(255, 255, 255, 0.1)" : "rgba(0, 0, 0, 0.05)"'
  );
  border: 1px solid
    v-bind(
      'props.theme === "dark" ? "rgba(255, 255, 255, 0.2)" : "rgba(0, 0, 0, 0.2)"'
    );
  border-radius: 4px;
  color: v-bind('props.theme === "dark" ? "white" : "#333"');
  font-size: 12px;
  font-weight: 500;
  outline: none;
  transition: all 0.2s;
}

.header-page-input:focus {
  border-color: #646cff;
  background: v-bind(
    'props.theme === "dark" ? "rgba(100, 108, 255, 0.15)" : "rgba(100, 108, 255, 0.1)"'
  );
}

.header-page-separator {
  font-size: 12px;
  color: v-bind(
    'props.theme === "dark" ? "rgba(255, 255, 255, 0.5)" : "rgba(0, 0, 0, 0.5)"'
  );
  margin: 0 4px;
}

.fullscreen-btn {
  margin-left: 4px;
}

.fullscreen-btn:hover:not(:disabled) {
  background: rgba(100, 108, 255, 0.4);
}

.header-controls {
  display: flex;
  gap: 8px;
}

.control-btn {
  background: transparent;
  border: none;
  color: v-bind(
    'props.theme === "dark" ? "rgba(255, 255, 255, 0.6)" : "rgba(0, 0, 0, 0.6)"'
  );
  font-size: 18px;
  cursor: pointer;
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
  transition: all 0.2s;
}

.control-btn:hover {
  background: v-bind(
    'props.theme === "dark" ? "rgba(255, 255, 255, 0.1)" : "rgba(0, 0, 0, 0.1)"'
  );
  color: v-bind('props.theme === "dark" ? "white" : "black"');
}

.control-btn.close:hover {
  background: #ff5f56;
  color: white;
}

/* Кнопка ориентации */
.header-orientation-btn {
  background: transparent;
  border: none;
  color: v-bind(
    'props.theme === "dark" ? "rgba(255, 255, 255, 0.6)" : "rgba(0, 0, 0, 0.6)"'
  );
  font-size: 18px;
  cursor: pointer;
  width: 24px;
  height: 24px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 4px;
  transition: all 0.2s;
  margin-right: 4px;
}

.header-orientation-btn:hover {
  background: v-bind(
    'props.theme === "dark" ? "rgba(255, 255, 255, 0.1)" : "rgba(0, 0, 0, 0.1)"'
  );
  color: v-bind('props.theme === "dark" ? "white" : "black"');
}

/* Ручка изменения размера */
.chat-resize-handle {
  height: 12px;
  cursor: row-resize;
  display: flex;
  align-items: center;
  justify-content: center;
  background: transparent;
  transition: background-color 0.2s;
}

.chat-resize-handle:hover,
.chat-resize-handle.dragging {
  background: rgba(100, 108, 255, 0.2);
}

.handle-dots {
  color: v-bind(
    'props.theme === "dark" ? "rgba(255, 255, 255, 0.3)" : "rgba(0, 0, 0, 0.3)"'
  );
  font-size: 16px;
  line-height: 1;
}

/* Сообщения */
.chat-messages {
  flex: 1;
  overflow-y: auto;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 15px;
  background: v-bind('props.theme === "dark" ? "#1e1e1e" : "#ffffff"');
  max-height: calc(100% - 120px); /* Учитываем высоту input */
}

.message {
  display: flex;
  gap: 10px;
  animation: slideIn 0.3s ease;
}

.message.user {
  flex-direction: row-reverse;
}

.message-avatar {
  width: 32px;
  height: 32px;
  border-radius: 16px;
  background: rgba(100, 108, 255, 0.2);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
  flex-shrink: 0;
}

.message-content {
  max-width: 70%;
}

.message.user .message-content {
  text-align: right;
}

.message-text {
  padding: 15px 20px;
  background: v-bind(
    'props.theme === "dark" ? "rgba(255, 255, 255, 0.1)" : "rgba(0, 0, 0, 0.05)"'
  );
  border-radius: 18px;
  font-size: v-bind(chatFontSize + 'px');
  line-height: 1.6;
  color: v-bind('props.theme === "dark" ? "white" : "#333"');
}

.message-text strong {
  color: #646cff;
  font-weight: 700;
}

.message-text em {
  font-style: italic;
  color: v-bind('props.theme === "dark" ? "#aaa" : "#666"');
}

.message-text h1,
.message-text h2,
.message-text h3 {
  margin: 10px 0;
  color: #646cff;
}

.message-text h1 {
  font-size: 32px;
}
.message-text h2 {
  font-size: 28px;
}
.message-text h3 {
  font-size: 24px;
}

.message-text hr {
  border: none;
  border-top: 2px solid rgba(100, 108, 255, 0.3);
  margin: 15px 0;
}

/* Сообщения */
.chat-messages {
  flex: 1;
  overflow-y: auto;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 15px;
  background: v-bind('props.theme === "dark" ? "#1e1e1e" : "#ffffff"');
  max-height: calc(100% - 120px); /* Учитываем высоту input */
}

.message {
  display: flex;
  gap: 10px;
  animation: slideIn 0.3s ease;
  max-width: 100%;
  overflow-wrap: break-word;
}

.message.user {
  flex-direction: row-reverse;
}

.message-avatar {
  width: 32px;
  height: 32px;
  border-radius: 16px;
  background: rgba(100, 108, 255, 0.2);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
  flex-shrink: 0;
}

.message-content {
  max-width: 90%;
  min-width: 0; /* Важно для работы flex-shrink */
}

.message.user .message-content {
  text-align: right;
}

.message-text {
  padding: 15px 20px;
  background: v-bind(
    'props.theme === "dark" ? "rgba(255, 255, 255, 0.1)" : "rgba(0, 0, 0, 0.05)"'
  );
  border-radius: 18px;
  font-size: v-bind(chatFontSize + 'px');
  line-height: 1.6;
  color: v-bind('props.theme === "dark" ? "white" : "#333"');
  word-wrap: break-word;
  overflow-wrap: break-word;
  word-break: break-word;
  max-width: 100%;
}

.message-text strong {
  color: #646cff;
  font-weight: 700;
}

.message-text em {
  font-style: italic;
  color: v-bind('props.theme === "dark" ? "#aaa" : "#666"');
}

.message-text h1,
.message-text h2,
.message-text h3 {
  margin: 10px 0;
  color: #646cff;
  word-wrap: break-word;
  overflow-wrap: break-word;
}

.message-text h1 {
  font-size: 32px;
}
.message-text h2 {
  font-size: 28px;
}
.message-text h3 {
  font-size: 24px;
}

.message-text hr {
  border: none;
  border-top: 2px solid rgba(100, 108, 255, 0.3);
  margin: 15px 0;
}

.message.user .message-text {
  background: rgba(100, 108, 255, 0.3);
}

/* Блок результата справочника с кнопкой «убрать» */
.reference-result {
  margin-top: 15px;
  padding-top: 15px;
  border-top: 2px solid rgba(100, 108, 255, 0.3);
  animation: slideIn 0.3s ease;
}

/* Строка с именем команды и описанием */
.reference-result-summary {
  margin-bottom: 4px;
}

.reference-result-dash {
  margin: 0 4px;
  opacity: 0.7;
}

/* Кликабельное имя команды: клик подставляет её в поле запроса */
.command-link {
  padding: 0;
  border: none;
  background: transparent;
  color: v-bind('props.theme === "dark" ? "#7dc8ff" : "#0f4c75"');
  font-family: inherit;
  font-size: inherit;
  font-weight: 700;
  line-height: inherit;
  text-align: left;
  text-decoration: underline dotted;
  text-underline-offset: 3px;
  cursor: pointer;
  transition: color 0.2s;
}

.command-link:hover {
  color: v-bind('props.theme === "dark" ? "#a8ddff" : "#083a59"');
  text-decoration: underline;
}

/* Команды из краткого списка «И ещё N» */
.command-link-inline {
  font-weight: 500;
  text-decoration-thickness: 1px;
}

.remove-result-btn {
  display: block;
  margin: 10px 0 0 auto;
  padding: 4px 14px;
  border: 1px solid rgba(100, 108, 255, 0.5);
  border-radius: 6px;
  background: transparent;
  color: #646cff;
  font-family: inherit;
  font-size: 13px;
  line-height: 1.4;
  cursor: pointer;
  transition:
    background-color 0.2s,
    color 0.2s;
}

.remove-result-btn:hover {
  background: rgba(100, 108, 255, 0.2);
}

.reference-remaining {
  margin-top: 15px;
  padding-top: 15px;
  border-top: 2px solid rgba(100, 108, 255, 0.3);
}

/* Общая кнопка «убрать» в конце ответа на запрос */
.remove-message-btn {
  margin-top: 18px;
  padding: 6px 18px;
  font-size: 14px;
  font-weight: 500;
}

/* Картинки в ответе: клик открывает их в модальном окне */
.message-text :deep(img.reference-image) {
  display: block;
  margin: 12px auto;
  max-width: 100%;
  height: auto;
  border-radius: 8px;
  cursor: zoom-in;
}

/* Модальное окно просмотра изображения — 80% экрана */
.image-preview-overlay {
  position: fixed;
  inset: 0;
  z-index: 30000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(0, 0, 0, 0.7);
  animation: fadeIn 0.2s ease;
}

.image-preview-window {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  /* Высота фиксирована, а ширина подстраивается под изображение */
  height: 80vh;
  width: fit-content;
  max-width: 100%;
  max-height: 100%;
  padding: 16px;
  border-radius: 12px;
  background: v-bind('props.theme === "dark" ? "#0a0a0a" : "#ffffff"');
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.5);
}

/* Тянем по высоте, ширина считается из пропорций картинки */
.image-preview-window img {
  height: 100%;
  width: auto;
  max-width: 100%;
  border-radius: 6px;
  object-fit: contain;
}

.image-preview-close {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 32px;
  height: 32px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: none;
  border-radius: 6px;
  background: rgba(100, 108, 255, 0.15);
  color: v-bind('props.theme === "dark" ? "white" : "#333"');
  font-size: 16px;
  cursor: pointer;
  transition:
    background-color 0.2s,
    color 0.2s;
}

.image-preview-close:hover {
  background: #ff5f56;
  color: white;
}

@media (max-width: 768px) {
  .image-preview-window {
    height: 60vh;
    max-width: 95vw;
  }
}

.message-time {
  font-size: 16px;
  opacity: 0.5;
  margin-top: 8px;
  color: v-bind('props.theme === "dark" ? "white" : "#333"');
}

.message-text pre code {
  font-family: 'Consolas', 'Courier New', monospace;
  font-size: 13px;
  line-height: 1.5;
  background: transparent;
  padding: 0;
  white-space: pre;
  word-wrap: normal;
  overflow-wrap: normal;
}

/* hljs подсветка синтаксиса в сообщениях помощника */
.message-text pre {
  margin: 10px 0;
  border-radius: 8px;
  overflow-x: auto;
  background: transparent !important;
  border: 1px solid v-bind('props.theme === "dark" ? "#30363d" : "#d0d7de"');
}

.message-text pre code.hljs {
  font-family: 'Consolas', 'Courier New', monospace;
  font-size: 13px;
  padding: 15px;
  background: #f6f8fa;
  color: #24292e;
}

.message-text code {
  font-family: 'Consolas', 'Courier New', monospace;
  background: v-bind('props.theme === "dark" ? "#2d2d2d" : "#f5f5f5"');
  padding: 2px 6px;
  border-radius: 4px;
  font-size: 13px;
  word-wrap: break-word;
  overflow-wrap: break-word;
  max-width: 100%;
}

/* Индикатор печатания */
.typing-indicator {
  display: flex;
  gap: 4px;
  padding: 12px 15px;
  background: v-bind(
    'props.theme === "dark" ? "rgba(255, 255, 255, 0.1)" : "rgba(0, 0, 0, 0.05)"'
  );
  border-radius: 18px;
}

.typing-indicator span {
  width: 8px;
  height: 8px;
  background: #646cff;
  border-radius: 4px;
  animation: typing 1.4s infinite;
}

.typing-indicator span:nth-child(2) {
  animation-delay: 0.2s;
}

.typing-indicator span:nth-child(3) {
  animation-delay: 0.4s;
}

/* Поле ввода */
.chat-input-area {
  padding: 20px;
  display: flex;
  gap: 15px;
  border-top: 1px solid
    v-bind(
      'props.theme === "dark" ? "rgba(255, 255, 255, 0.1)" : "rgba(0, 0, 0, 0.1)"'
    );
  background: v-bind('props.theme === "dark" ? "#1e1e1e" : "#ffffff"');
}

.chat-input-area textarea {
  flex: 1;
  padding: 15px;
  border-radius: 20px;
  border: 1px solid
    v-bind(
      'props.theme === "dark" ? "rgba(255, 255, 255, 0.2)" : "rgba(0, 0, 0, 0.2)"'
    );
  background: v-bind(
    'props.theme === "dark" ? "rgba(0, 0, 0, 0.2)" : "rgba(0, 0, 0, 0.05)"'
  );
  color: v-bind('props.theme === "dark" ? "white" : "#333"');
  resize: none;
  font-family: inherit;
  font-size: 20px;
  max-height: 200px;
}

.chat-input-area textarea:focus {
  outline: none;
  border-color: #646cff;
}

.send-btn {
  width: 40px;
  height: 40px;
  border-radius: 20px;
  border: none;
  background: linear-gradient(135deg, #646cff, #9089fc);
  color: white;
  cursor: pointer;
  transition: all 0.2s;
  font-size: 18px;
}

.send-btn:hover:not(:disabled) {
  transform: scale(1.1);
}

.send-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* Минимизированное состояние */
.ai-chat-window.minimized {
  height: 60px !important;
  overflow: hidden;
}

/* Анимации */
@keyframes fadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes slideIn {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes pulse {
  0%,
  100% {
    transform: scale(1);
  }
  50% {
    transform: scale(1.1);
  }
}

@keyframes pulse-ring {
  0% {
    transform: scale(1);
    opacity: 1;
  }
  100% {
    transform: scale(1.5);
    opacity: 0;
  }
}

@keyframes typing {
  0%,
  100% {
    opacity: 0.4;
    transform: translateY(0);
  }
  50% {
    opacity: 1;
    transform: translateY(-5px);
  }
}

/* Скроллбар */
.chat-messages::-webkit-scrollbar {
  width: 8px;
}

.chat-messages::-webkit-scrollbar-track {
  background: transparent;
}

.chat-messages::-webkit-scrollbar-thumb {
  background: rgba(100, 108, 255, 0.3);
  border-radius: 3px;
}

.chat-messages::-webkit-scrollbar-thumb:hover {
  background: rgba(100, 108, 255, 0.5);
}

/* Мобильная адаптация */
@media (max-width: 768px) {
  .ai-chat-window {
    width: 100%;
    height: 80vh !important;
  }

  .ai-chat-overlay {
    padding: 10px;
  }
}

/* PDF Viewer */
.pdf-viewer {
  flex: 1;
  display: flex;
  flex-direction: column;
  background: v-bind('props.theme === "dark" ? "#1e1e1e" : "#ffffff"');
  overflow: hidden;
}

.pdf-canvas-container {
  flex: 1;
  overflow: auto;
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 0;
  position: relative;
  background: v-bind('props.theme === "dark" ? "#0a0a0a" : "#f5f5f5"');
}

.pdf-canvas {
  box-shadow: 0 4px 20px rgba(0, 0, 0, 0.3);
  background: white;
  max-width: 100%;
  height: auto;
}

.pdf-loading {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  font-size: 18px;
  color: #646cff;
}

.pdf-error {
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  padding: 20px;
  background: rgba(255, 0, 0, 0.1);
  border: 1px solid rgba(255, 0, 0, 0.3);
  border-radius: 8px;
  color: #ff4444;
  font-size: 14px;
  text-align: center;
  max-width: 80%;
}

/* Fullscreen кнопка и режим */
.fullscreen-btn {
  margin-left: 8px;
}

.fullscreen-btn:hover:not(:disabled) {
  background: rgba(100, 108, 255, 0.4);
}

/* Полноэкранный PDF отрисовывается прямо в body (см. Teleport в шаблоне) и должен
   быть выше любых элементов интерфейса: верхней панели (10000), тест-меню (20000) и т.д. */
.pdf-viewer.fullscreen {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 30000;
  background: v-bind('props.theme === "dark" ? "#0a0a0a" : "#f5f5f5"');
}

.pdf-viewer.fullscreen .pdf-canvas-container {
  height: calc(100vh - 50px);
  /* Слева оставляем место под панель навигации (20px отступ + ~68px ширина),
     иначе страница PDF уходит под неё */
  padding: 0 0 0 100px;
  display: flex;
  justify-content: center;
  align-items: center;
}

.pdf-viewer.fullscreen .pdf-canvas {
  max-width: 100%;
  max-height: 100vh;
  object-fit: contain;
}

/* Боковая навигация в полноэкранном режиме */
.pdf-side-nav {
  position: fixed;
  left: 20px;
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 16px 10px;
  background: v-bind(
    'props.theme === "dark" ? "rgba(30, 30, 30, 0.95)" : "rgba(255, 255, 255, 0.95)"'
  );
  border: 1px solid
    v-bind(
      'props.theme === "dark" ? "rgba(255, 255, 255, 0.15)" : "rgba(0, 0, 0, 0.15)"'
    );
  border-radius: 12px;
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.4);
  backdrop-filter: blur(10px);
  z-index: 10001;
}

.side-nav-btn {
  width: 44px;
  height: 44px;
  border-radius: 8px;
  border: 1px solid
    v-bind(
      'props.theme === "dark" ? "rgba(255, 255, 255, 0.2)" : "rgba(0, 0, 0, 0.2)"'
    );
  background: v-bind(
    'props.theme === "dark" ? "rgba(255, 255, 255, 0.1)" : "rgba(0, 0, 0, 0.05)"'
  );
  color: v-bind('props.theme === "dark" ? "white" : "#333"');
  cursor: pointer;
  font-size: 18px;
  transition: all 0.2s;
  display: flex;
  align-items: center;
  justify-content: center;
}

.side-nav-btn:hover:not(:disabled) {
  background: rgba(100, 108, 255, 0.3);
  border-color: #646cff;
  transform: scale(1.1);
}

.side-nav-btn:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}

.side-page-input {
  width: 44px;
  height: 44px;
  text-align: center;
  background: v-bind(
    'props.theme === "dark" ? "rgba(255, 255, 255, 0.1)" : "rgba(0, 0, 0, 0.05)"'
  );
  border: 1px solid
    v-bind(
      'props.theme === "dark" ? "rgba(255, 255, 255, 0.2)" : "rgba(0, 0, 0, 0.2)"'
    );
  border-radius: 8px;
  color: v-bind('props.theme === "dark" ? "white" : "#333"');
  font-size: 16px;
  font-weight: 600;
  outline: none;
  transition: all 0.2s;
}

.side-page-input:focus {
  border-color: #646cff;
  background: v-bind(
    'props.theme === "dark" ? "rgba(100, 108, 255, 0.2)" : "rgba(100, 108, 255, 0.1)"'
  );
}

.fullscreen-exit-btn {
  margin-top: 8px;
  background: rgba(255, 95, 86, 0.2);
  border-color: rgba(255, 95, 86, 0.4);
}

.fullscreen-exit-btn:hover {
  background: rgba(255, 95, 86, 0.5);
  border-color: #ff5f56;
}

.side-page-info {
  font-size: 16px;
  color: v-bind('props.theme === "dark" ? "white" : "#333"');
  font-weight: 700;
  text-align: center;
  padding: 8px 0;
}
</style>

<!-- Глобальные стили для переопределения highlight.js в темной теме -->
<style>
.theme-dark .message-text pre code.hljs {
  background: #1e1e1e !important;
  color: #d4d4d4 !important;
}

.theme-dark .message-text pre code.hljs .hljs-keyword,
.theme-dark .message-text pre code.hljs .hljs-doctag,
.theme-dark .message-text pre code.hljs .hljs-template-tag,
.theme-dark .message-text pre code.hljs .hljs-type,
.theme-dark .message-text pre code.hljs .hljs-variable.language_ {
  color: #569cd6 !important;
}

.theme-dark .message-text pre code.hljs .hljs-title.function_,
.theme-dark .message-text pre code.hljs .hljs-title,
.theme-dark .message-text pre code.hljs .hljs-function {
  color: #dcdcaa !important;
}

.theme-dark .message-text pre code.hljs .hljs-string,
.theme-dark .message-text pre code.hljs .hljs-template {
  color: #ce9178 !important;
}

.theme-dark .message-text pre code.hljs .hljs-comment {
  color: #6a9955 !important;
}

.theme-dark .message-text pre code.hljs .hljs-number {
  color: #b5cea8 !important;
}

.theme-dark .message-text pre code.hljs .hljs-property,
.theme-dark .message-text pre code.hljs .hljs-template-variable,
.theme-dark .message-text pre code.hljs .hljs-variable,
.theme-dark .message-text pre code.hljs .hljs-params,
.theme-dark .message-text pre code.hljs .hljs-tag .hljs-attr {
  color: #9cdcfe !important;
}

.theme-dark .message-text pre code.hljs .hljs-operator,
.theme-dark .message-text pre code.hljs .hljs-punctuation,
.theme-dark .message-text pre code.hljs .hljs-subst {
  color: #d4d4d4 !important;
}

.theme-dark .message-text pre code.hljs .hljs-tag,
.theme-dark .message-text pre code.hljs .hljs-meta .hljs-keyword {
  color: #569cd6 !important;
}

.theme-dark .message-text pre code.hljs .hljs-tag .hljs-name {
  color: #89d185 !important;
}

.theme-dark .message-text pre code.hljs .hljs-built_in,
.theme-dark .message-text pre code.hljs .hljs-symbol {
  color: #4ec9b0 !important;
}

.theme-dark .message-text pre code.hljs .hljs-section {
  color: #569cd6 !important;
  font-weight: bold !important;
}

.theme-dark .message-text pre code.hljs .hljs-bullet {
  color: #d7ba7d !important;
}
</style>
