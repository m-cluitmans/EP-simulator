import { activeTool, discFromDrag, INSPECT_OPTION, rectFromDrag, squareFromDrag } from '../mapEditing';

describe('mouse tools on the tissue maps', () => {
  test('a drag draws a square from the start cell; centre and side as the engine places it', () => {
    // (20,30) to (34,44): side 15, top-left (20,30), centre (27,37)
    expect(squareFromDrag({ row: 20, col: 30 }, { row: 34, col: 44 }, 10, 30, 100, 100)).toEqual({ row: 27, col: 37, size: 15 });
    // Dragging up and left from the start cell
    expect(squareFromDrag({ row: 54, col: 79 }, { row: 45, col: 70 }, 10, 30, 100, 100)).toEqual({ row: 50, col: 75, size: 10 });
    // Side is capped
    expect(squareFromDrag({ row: 0, col: 0 }, { row: 90, col: 90 }, 10, 30, 100, 100).size).toBe(30);
  });

  test('a click moves the square and keeps its size', () => {
    expect(squareFromDrag({ row: 60, col: 70 }, { row: 60, col: 70 }, 15, 30, 100, 100)).toEqual({ row: 60, col: 70, size: 15 });
  });

  test('rectangles: drag gives the spanned cells, a click centres the old size on the cell', () => {
    expect(rectFromDrag({ row: 70, col: 80 }, { row: 30, col: 60 }, { width: 5, height: 5 }, 100, 100))
      .toEqual({ row: 30, col: 60, width: 21, height: 41 });
    expect(rectFromDrag({ row: 50, col: 50 }, { row: 50, col: 50 }, { width: 20, height: 40 }, 100, 100))
      .toEqual({ row: 30, col: 40, width: 20, height: 40 });
    // Kept inside the grid
    expect(rectFromDrag({ row: 99, col: 99 }, { row: 99, col: 99 }, { width: 20, height: 40 }, 100, 100))
      .toEqual({ row: 60, col: 80, width: 20, height: 40 });
  });

  test('discs: centre at the start of the drag, radius to the pointer, clamped', () => {
    expect(discFromDrag({ row: 40, col: 40 }, { row: 40, col: 52 }, 10, 2, 30)).toEqual({ row: 40, col: 40, radius: 12 });
    expect(discFromDrag({ row: 40, col: 40 }, { row: 40, col: 41 }, 10, 2, 30).radius).toBe(2);
    expect(discFromDrag({ row: 10, col: 20 }, { row: 10, col: 20 }, 10, 2, 30)).toEqual({ row: 10, col: 20, radius: 10 });
  });

  test('inspect is the default and the fallback when a tool is not available', () => {
    expect(activeTool('drawS2', [INSPECT_OPTION])).toBe('inspect');
    expect(activeTool('drawS2', [INSPECT_OPTION, { tool: 'drawS2', label: '', hint: '' }])).toBe('drawS2');
  });
});
