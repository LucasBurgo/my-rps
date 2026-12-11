"""Start the separate RPS lab with optional saved-file refresh."""

from app import app
from launcher import launch

if __name__ == "__main__":
    launch(app, __doc__)
