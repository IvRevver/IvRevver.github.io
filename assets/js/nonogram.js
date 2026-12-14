(() => {
  const sizeInput = document.querySelector("#puzzle-size");
  const fileInput = document.querySelector("#picture");
  const newGameButton = document.querySelector("#new-game");
  const checkButton = document.querySelector("#check-game");
  const message = document.querySelector("#game-message");
  const puzzle = document.querySelector("#nonogram");
  const sourceCanvas = document.querySelector("#source-image");
  const solutionCanvas = document.querySelector("#solution");
  const solutionWrap = document.querySelector("#solution-wrap");
  const board = document.querySelector("#board");
  const rowClues = document.querySelector("#row-clues");
  const columnClues = document.querySelector("#column-clues");
  const sourceContext = sourceCanvas.getContext("2d", { willReadFrequently: true });
  const solutionContext = solutionCanvas.getContext("2d");
  let size = Number(sizeInput.value);
  let sourceImage = null;
  let answer = [];
  let cells = [];
  let latestPictureRequest = 0;
  let stroke = null;
  let suppressClick = false;

  function getRuns(values) {
    const runs = [];
    let length = 0;
    for (const value of values) {
      if (value) {
        length += 1;
      } else if (length) {
        runs.push(length);
        length = 0;
      }
    }
    if (length) runs.push(length);
    return runs.length ? runs : [0];
  }

  function drawClues() {
    rowClues.replaceChildren();
    columnClues.replaceChildren();
    const rows = answer.map(getRuns);
    const columns = Array.from({ length: size }, (_, x) =>
      getRuns(answer.map((row) => row[x]))
    );
    const depth = Math.max(1, ...rows.map((runs) => runs.length), ...columns.map((runs) => runs.length));
    puzzle.style.setProperty("--clue-depth", depth);

    rows.forEach((runs, y) => {
      const clue = document.createElement("div");
      clue.className = "row-clue";
      clue.setAttribute("aria-label", `Строка ${y + 1}: ${runs.join(", ")}`);
      clue.textContent = runs.join(" ");
      rowClues.append(clue);
    });
    columns.forEach((runs, x) => {
      const clue = document.createElement("div");
      clue.className = "column-clue";
      clue.setAttribute("aria-label", `Столбец ${x + 1}: ${runs.join(", ")}`);
      runs.forEach((run) => {
        const number = document.createElement("span");
        number.textContent = run;
        clue.append(number);
      });
      columnClues.append(clue);
    });
  }

  function cycleCell(cell) {
    const state = (Number(cell.dataset.state) + 1) % 3;
    const index = Number(cell.dataset.index);
    const row = Math.floor(index / size) + 1;
    const column = index % size + 1;
    const stateLabel = ["пусто", "закрашено", "помечено пустым"][state];
    cell.dataset.state = state;
    cell.classList.toggle("filled", state === 1);
    cell.classList.toggle("marked", state === 2);
    cell.textContent = state === 2 ? "×" : "";
    cell.setAttribute("aria-label", `Строка ${row}, столбец ${column}, ${stateLabel}`);
  }

  function visitCell(index) {
    if (stroke.visited.has(index)) return;
    stroke.visited.add(index);
    cycleCell(cells[index]);
  }

  function cycleCellsBetween(from, to) {
    let x = from % size;
    let y = Math.floor(from / size);
    const endX = to % size;
    const endY = Math.floor(to / size);
    const dx = Math.abs(endX - x);
    const dy = Math.abs(endY - y);
    const stepX = x < endX ? 1 : -1;
    const stepY = y < endY ? 1 : -1;
    let error = dx - dy;

    // Visit any cells the pointer skipped between two movement events.
    while (true) {
      visitCell(y * size + x);
      if (x === endX && y === endY) break;
      const stepError = 2 * error;
      if (stepError > -dy) {
        error -= dy;
        x += stepX;
      }
      if (stepError < dx) {
        error += dx;
        y += stepY;
      }
    }
  }

  function extendStroke(event) {
    const cell = event.target.closest?.(".nonogram-cell");
    if (!cell || !board.contains(cell)) {
      stroke.lastIndex = null;
      return;
    }

    const index = Number(cell.dataset.index);
    cycleCellsBetween(stroke.lastIndex ?? index, index);
    stroke.lastIndex = index;
  }

  function startGame() {
    if (!answer.length) return;
    stroke = null;
    suppressClick = false;
    cells = [];
    puzzle.style.setProperty("--size", size);
    board.setAttribute("aria-label", `Сетка ${size} на ${size}`);
    board.replaceChildren();
    answer.forEach((row, y) => row.forEach((_, x) => {
      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = "nonogram-cell";
      if ((y + 1) % 5 === 0) cell.style.borderBottom = "2px solid var(--bs-secondary-color)";
      cell.setAttribute("role", "gridcell");
      cell.setAttribute("aria-label", `Строка ${y + 1}, столбец ${x + 1}, пусто`);
      cell.dataset.state = "0";
      cell.dataset.index = y * size + x;
      cell.addEventListener("click", (event) => {
        if (suppressClick && event.detail > 0) return;
        cycleCell(cell);
      });
      cells.push(cell);
      board.append(cell);
    }));
    drawClues();
    puzzle.hidden = false;
    solutionWrap.hidden = true;
    checkButton.disabled = false;
    message.className = "alert alert-info";
    message.textContent = "Нажмите на клетку или проведите по нескольким клеткам с зажатой левой кнопкой. Состояния меняются по кругу: пустая → закрашенная → крестик → пустая.";
  }

  function generateGame(image) {
    const newSize = Number(sizeInput.value);
    const crop = Math.min(image.width, image.height);
    sourceCanvas.width = newSize;
    sourceCanvas.height = newSize;
    sourceContext.fillStyle = "white";
    sourceContext.fillRect(0, 0, newSize, newSize);
    sourceContext.drawImage(image, (image.width - crop) / 2, (image.height - crop) / 2, crop, crop, 0, 0, newSize, newSize);

    const pixels = sourceContext.getImageData(0, 0, newSize, newSize).data;
    answer = Array.from({ length: newSize }, (_, y) => Array.from({ length: newSize }, (_, x) => {
      const offset = (y * newSize + x) * 4;
      const luminance = pixels[offset] * 0.299 + pixels[offset + 1] * 0.587 + pixels[offset + 2] * 0.114;
      return pixels[offset + 3] > 64 && luminance < 128 ? 1 : 0;
    }));
    size = newSize;

    solutionCanvas.width = size;
    solutionCanvas.height = size;
    solutionContext.fillStyle = "white";
    solutionContext.fillRect(0, 0, size, size);
    solutionContext.fillStyle = "black";
    answer.forEach((row, y) => row.forEach((filled, x) => {
      if (filled) solutionContext.fillRect(x, y, 1, 1);
    }));
    newGameButton.disabled = false;
    startGame();
  }

  async function loadPicture({ file, avatarUrl }) {
    const requestId = ++latestPictureRequest;
    if (file && file.size > 10 * 1024 * 1024) {
      message.className = "alert alert-danger";
      message.textContent = "Выберите изображение размером до 10 МБ.";
      return;
    }
    try {
      let picture = file;
      if (avatarUrl) {
        const response = await fetch(avatarUrl);
        if (!response.ok) throw new Error("Не удалось загрузить портрет");
        picture = await response.blob();
      }
      if (requestId !== latestPictureRequest) return;
      const image = await createImageBitmap(picture);
      if (requestId !== latestPictureRequest) {
        image.close();
        return;
      }
      try {
        generateGame(image);
      } catch (error) {
        image.close();
        throw error;
      }
      sourceImage?.close();
      sourceImage = image;
    } catch {
      if (requestId !== latestPictureRequest) return;
      message.className = avatarUrl ? "alert alert-warning" : "alert alert-danger";
      message.textContent = avatarUrl
        ? "Не удалось загрузить портрет Яндекса. Выберите своё изображение."
        : "Не удалось прочитать файл. Попробуйте другое изображение.";
    }
  }

  board.addEventListener("pointerdown", (event) => {
    suppressClick = false;
    const cell = event.target.closest(".nonogram-cell");
    if (!cell || event.pointerType !== "mouse" || event.button !== 0) return;
    const index = Number(cell.dataset.index);
    stroke = { pointerId: event.pointerId, lastIndex: index, visited: new Set() };
    suppressClick = true;
    visitCell(index);
  });
  window.addEventListener("pointermove", (event) => {
    if (!stroke || stroke.pointerId !== event.pointerId) return;
    if (event.buttons & 1) {
      extendStroke(event);
    } else {
      // Releasing one mouse button while another is held may emit pointermove.
      stroke = null;
    }
  });
  window.addEventListener("pointerup", (event) => {
    if (!stroke || stroke.pointerId !== event.pointerId) return;
    extendStroke(event);
    stroke = null;
  });
  window.addEventListener("pointercancel", (event) => {
    if (stroke?.pointerId === event.pointerId) stroke = null;
  });
  window.addEventListener("blur", () => {
    stroke = null;
  });

  fileInput.addEventListener("change", () => {
    const file = fileInput.files[0];
    if (file) loadPicture({ file });
  });
  sizeInput.addEventListener("change", () => {
    if (sourceImage) generateGame(sourceImage);
  });
  newGameButton.addEventListener("click", startGame);
  checkButton.addEventListener("click", () => {
    const correct = cells.every((cell, index) => (cell.dataset.state === "1") === Boolean(answer[Math.floor(index / size)][index % size]));
    if (correct) {
      message.className = "alert alert-success";
      message.textContent = "Верно! Вы собрали пиксельное изображение.";
      solutionWrap.hidden = false;
    } else {
      message.className = "alert alert-warning";
      message.textContent = "Пока не совпало. Проверьте строки и столбцы ещё раз.";
    }
  });

  const avatarUrl = puzzle.dataset.avatarUrl;
  if (avatarUrl) loadPicture({ avatarUrl });
})();
