#!/usr/bin/env python
"""Django's command-line utility for administrative tasks."""
import os
import sys


def main():
    """Run administrative tasks."""
    import sys
    import warnings
    from pathlib import Path

    # Suppress google.api_core Python EOL FutureWarning if invoked from legacy Python 3.11
    warnings.filterwarnings(
        'ignore',
        message=r'You are using a Python version .* google\.api_core',
        category=FutureWarning,
    )

    BASE_DIR = Path(__file__).resolve().parent
    # Add BASE_DIR to sys.path so apps.media can be imported
    sys.path.insert(0, str(BASE_DIR))

    os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
    try:
        from django.core.management import execute_from_command_line
    except ImportError as exc:
        raise ImportError(
            "Couldn't import Django. Are you sure it's installed and "
            "available on your PYTHONPATH environment variable? Did you "
            "forget to activate a virtual environment?"
        ) from exc
    execute_from_command_line(sys.argv)


if __name__ == '__main__':
    main()
