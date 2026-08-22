"""Turn raw PaddleOCR detections into reading-ordered lines.

PaddleOCR returns one detection per text fragment, not per visual line. A
receipt's item name and its price are two separate detections sitting on the
same row, so every downstream parser needs them stitched back together first.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from statistics import median


@dataclass
class TextBlock:
    """A single PaddleOCR detection."""

    text: str
    confidence: float
    # Polygon as [[x, y], ...]; PaddleOCR emits 4 points, clockwise from
    # top-left, but we tolerate any number.
    polygon: list[list[float]] = field(default_factory=list)

    @property
    def xs(self) -> list[float]:
        return [p[0] for p in self.polygon] or [0.0]

    @property
    def ys(self) -> list[float]:
        return [p[1] for p in self.polygon] or [0.0]

    @property
    def left(self) -> float:
        return min(self.xs)

    @property
    def right(self) -> float:
        return max(self.xs)

    @property
    def top(self) -> float:
        return min(self.ys)

    @property
    def bottom(self) -> float:
        return max(self.ys)

    @property
    def height(self) -> float:
        return max(self.bottom - self.top, 1.0)

    @property
    def center_y(self) -> float:
        return (self.top + self.bottom) / 2

    def to_dict(self) -> dict:
        return {
            "text": self.text,
            "confidence": round(self.confidence, 4),
            "box": [[round(x, 1), round(y, 1)] for x, y in self.polygon],
        }


@dataclass
class Line:
    """One visual row, left-to-right."""

    blocks: list[TextBlock]
    page: int = 1

    @property
    def text(self) -> str:
        return " ".join(b.text for b in self.blocks).strip()

    @property
    def confidence(self) -> float:
        if not self.blocks:
            return 0.0
        return sum(b.confidence for b in self.blocks) / len(self.blocks)

    @property
    def top(self) -> float:
        return min(b.top for b in self.blocks)

    @property
    def bottom(self) -> float:
        return max(b.bottom for b in self.blocks)

    @property
    def left(self) -> float:
        return min(b.left for b in self.blocks)

    @property
    def right(self) -> float:
        return max(b.right for b in self.blocks)

    def right_of(self, fraction: float, page_width: float) -> list[TextBlock]:
        """Blocks starting past `fraction` of the page width."""
        cutoff = page_width * fraction
        return [b for b in self.blocks if b.left >= cutoff]

    def to_dict(self) -> dict:
        return {
            "text": self.text,
            "confidence": round(self.confidence, 4),
            "page": self.page,
            "top": round(self.top, 1),
        }


def group_lines(blocks: list[TextBlock], page: int = 1, tolerance: float = 0.6) -> list[Line]:
    """Group detections into rows.

    Two blocks share a row when their vertical centres are closer than
    `tolerance` times the median glyph height. Using the median rather than a
    fixed pixel value keeps the grouping stable across a phone photo of a
    receipt and a 300-DPI statement scan.
    """
    usable = [b for b in blocks if b.text.strip()]
    if not usable:
        return []

    threshold = median(b.height for b in usable) * tolerance
    rows: list[list[TextBlock]] = []
    for block in sorted(usable, key=lambda b: (b.center_y, b.left)):
        placed = False
        for row in rows:
            row_center = sum(b.center_y for b in row) / len(row)
            if abs(block.center_y - row_center) <= threshold:
                row.append(block)
                placed = True
                break
        if not placed:
            rows.append([block])

    lines = [Line(blocks=sorted(row, key=lambda b: b.left), page=page) for row in rows]
    lines.sort(key=lambda ln: (ln.top, ln.left))
    return lines


def page_width(blocks: list[TextBlock]) -> float:
    """Widest right edge seen, used to reason about column positions."""
    if not blocks:
        return 1.0
    return max(max(b.right for b in blocks), 1.0)


def plain_text(lines: list[Line]) -> str:
    return "\n".join(ln.text for ln in lines)
