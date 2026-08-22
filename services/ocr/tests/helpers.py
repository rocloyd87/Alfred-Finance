"""Build synthetic OCR output so parsers can be tested without PaddleOCR."""

from app.parsers.layout import TextBlock, group_lines

CHAR_WIDTH = 9.0
ROW_HEIGHT = 22.0


def block(text: str, row: int, col: float, height: float = 18.0) -> TextBlock:
    left = col * CHAR_WIDTH
    top = row * ROW_HEIGHT
    return TextBlock(
        text=text,
        confidence=0.95,
        polygon=[
            [left, top],
            [left + len(text) * CHAR_WIDTH, top],
            [left + len(text) * CHAR_WIDTH, top + height],
            [left, top + height],
        ],
    )


def render(spec: list[tuple[int, float, str]], page: int = 1):
    """spec entries are (row, column, text)."""
    blocks = [block(text, row, col) for row, col, text in spec]
    return group_lines(blocks, page=page)
