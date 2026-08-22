import sys
from pathlib import Path

# Tests import the app package directly; the inference stack is not needed for
# the parser suite.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
