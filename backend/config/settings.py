"""
Django settings for MentiQ E-Learning Platform
Production-ready configuration with PostgreSQL, Redis, Celery
"""

import sys
from datetime import timedelta
from pathlib import Path

from django.core.exceptions import ImproperlyConfigured
from django.core.management.utils import get_random_secret_key
from environs import Env
import dj_database_url

# Initialize environment variables
env = Env()
env.read_env()

# Build paths inside the project
BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.append(str(BASE_DIR))
sys.path.append(str(BASE_DIR / 'apps'))

# Security Settings
DEBUG = env.bool('DEBUG', False)

_INSECURE_SECRET_KEYS = {
    'django-insecure-change-this-in-production',
    'your-secret-key-here-change-in-production',
    'change-me-in-production',
    'dev-secret-key-mentiq',
    '',
}

_secret_key_env = env.str('SECRET_KEY', default=None)

is_insecure_key = (
    not _secret_key_env
    or _secret_key_env.strip() in _INSECURE_SECRET_KEYS
    or _secret_key_env.strip().startswith('django-insecure-')
)

if is_insecure_key:
    if not DEBUG:
        raise ImproperlyConfigured("SECRET_KEY environment variable must be securely set in production.")
    SECRET_KEY = get_random_secret_key()
else:
    SECRET_KEY = _secret_key_env.strip()

ALLOWED_HOSTS = ['*'] if DEBUG else env.list('ALLOWED_HOSTS', ['localhost', '127.0.0.1', '.onrender.com'])

# Application definition
INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.staticfiles',
    
    # Third-party apps
    'rest_framework',
    'rest_framework_simplejwt',
    'rest_framework_simplejwt.token_blacklist',
    'corsheaders',
    'django_filters',
    'drf_spectacular',
    'django_celery_beat',
    'django_celery_results',
    'cloudinary_storage',  # must be above `django.contrib.staticfiles` check if needed, but here is fine for media
    'cloudinary',
    
    # Local apps
    'apps.core',
    'apps.users',
    'apps.students',
    'apps.teachers',
    'apps.courses',
    'apps.lessons',
    'apps.quizzes',
    'apps.enrollments',
    'apps.progress',
    'apps.live_classes',
    'apps.announcements',
    'apps.notifications',
    'apps.payments',
    'apps.analytics',
    # 'apps.media',  # Temporarily disabled for deployment
    'apps.ai_tutor',
    'apps.intelligence',
    'apps.emails',
    'apps.attendance',
    'apps.offline',
    'apps.parents',
    'apps.community',
    'apps.assignments',
    'fcm_django',
]

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware',
    'corsheaders.middleware.CorsMiddleware',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
    'apps.core.middleware.RequestLoggingMiddleware',
    'apps.ai_tutor.middleware.CognitiveStateMiddleware',
]

ROOT_URLCONF = 'config.urls'

TEMPLATES = [
    {
        'BACKEND': 'django.template.backends.django.DjangoTemplates',
        'DIRS': [BASE_DIR / 'templates'],
        'APP_DIRS': True,
        'OPTIONS': {
            'context_processors': [
                'django.template.context_processors.debug',
                'django.template.context_processors.request',
                'django.contrib.auth.context_processors.auth',
                'django.contrib.messages.context_processors.messages',
            ],
        },
    },
]

WSGI_APPLICATION = 'config.wsgi.application'

# Database (PostgreSQL / SQLite)
db_url = env.str('DATABASE_URL', f'sqlite:///{BASE_DIR / "db.sqlite3"}')
is_postgres = db_url.startswith('postgres://') or db_url.startswith('postgresql://')

DATABASES = {
    'default': dj_database_url.config(
        default=db_url,
        conn_max_age=600,
        conn_health_checks=not DEBUG,
        ssl_require=is_postgres and (not DEBUG),
    )
}

# Custom User Model
AUTH_USER_MODEL = 'users.User'

# Password validation
AUTH_PASSWORD_VALIDATORS = [
    {
        'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator',
        'OPTIONS': {
            'min_length': 8,
        }
    },
    {
        'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator',
    },
    {
        'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator',
    },
]

# Internationalization
LANGUAGE_CODE = 'en-us'
TIME_ZONE = 'UTC'
USE_I18N = True
USE_TZ = True

# Static files (CSS, JavaScript, Images)
STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'
STATICFILES_DIRS = [BASE_DIR / 'static']
STATICFILES_STORAGE = 'whitenoise.storage.CompressedManifestStaticFilesStorage'

# Media files
MEDIA_URL = '/media/'
MEDIA_ROOT = BASE_DIR / 'media'

# Default primary key field type
DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'

# REST Framework Configuration
REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': [
        'rest_framework_simplejwt.authentication.JWTAuthentication',
    ],
    'DEFAULT_PERMISSION_CLASSES': [
        'rest_framework.permissions.IsAuthenticated',
    ],
    'DEFAULT_PAGINATION_CLASS': 'rest_framework.pagination.PageNumberPagination',
    'PAGE_SIZE': 20,
    'DEFAULT_FILTER_BACKENDS': [
        'django_filters.rest_framework.DjangoFilterBackend',
        'rest_framework.filters.SearchFilter',
        'rest_framework.filters.OrderingFilter',
    ],
    'DEFAULT_SCHEMA_CLASS': 'drf_spectacular.openapi.AutoSchema',
    'DEFAULT_THROTTLE_CLASSES': [
        'rest_framework.throttling.AnonRateThrottle',
        'rest_framework.throttling.UserRateThrottle',
    ],
    'DEFAULT_THROTTLE_RATES': {
        'anon': '100/hour',
        'user': '1000/hour',
        'password_reset_request': '5/minute',
        'password_reset_verify': '10/minute',
    },
    'EXCEPTION_HANDLER': 'apps.core.exceptions.custom_exception_handler',
}

# JWT Configuration
SIMPLE_JWT = {
    'ACCESS_TOKEN_LIFETIME': timedelta(minutes=env.int('JWT_ACCESS_TOKEN_LIFETIME', 60)),
    'REFRESH_TOKEN_LIFETIME': timedelta(minutes=env.int('JWT_REFRESH_TOKEN_LIFETIME', 1440)),
    'ROTATE_REFRESH_TOKENS': True,
    'BLACKLIST_AFTER_ROTATION': True,
    'UPDATE_LAST_LOGIN': False,
    'ALGORITHM': env.str('JWT_ALGORITHM', 'HS256'),
    'SIGNING_KEY': env.str('JWT_SECRET_KEY', SECRET_KEY),
    'AUTH_HEADER_TYPES': ('Bearer',),
    'USER_ID_FIELD': 'id',
    'USER_ID_CLAIM': 'user_id',
    'AUTH_TOKEN_CLASSES': ('rest_framework_simplejwt.tokens.AccessToken',),
    'TOKEN_TYPE_CLAIM': 'token_type',
}

# CORS Configuration
CORS_ALLOWED_ORIGINS = env.list(
    'CORS_ALLOWED_ORIGINS',
    ['http://localhost:3000', 'http://localhost:8081', 'http://localhost:5173']
)
CORS_ALLOWED_ORIGIN_REGEXES = env.list(
    'CORS_ALLOWED_ORIGIN_REGEXES',
    [r'^https://.*\.vercel\.app$'] if not DEBUG else [],
)
CSRF_TRUSTED_ORIGINS = env.list(
    'CSRF_TRUSTED_ORIGINS',
    ['http://localhost:3000', 'http://localhost:8081', 'http://localhost:5173']
    if DEBUG
    else ['https://*.vercel.app', 'https://*.onrender.com'],
)
CORS_ALLOW_CREDENTIALS = True
CORS_ALLOW_METHODS = [
    'DELETE',
    'GET',
    'OPTIONS',
    'PATCH',
    'POST',
    'PUT',
]

# Cache Configuration - Use Redis in production or when explicitly opted in; LocMemCache in local dev
# so DRF rate throttles do not incur cross-region network round-trips on every API request.
REDIS_URL = env.str('REDIS_URL', '')
USE_REMOTE_REDIS = env.bool('USE_REMOTE_REDIS', not DEBUG)
if REDIS_URL and USE_REMOTE_REDIS:
    CACHES = {
        'default': {
            'BACKEND': 'django_redis.cache.RedisCache',
            'LOCATION': REDIS_URL,
            'OPTIONS': {
                'CLIENT_CLASS': 'django_redis.client.DefaultClient',
                'IGNORE_EXCEPTIONS': True,
            },
            'TIMEOUT': 300,
        }
    }
else:
    CACHES = {
        'default': {
            'BACKEND': 'django.core.cache.backends.locmem.LocMemCache',
            'LOCATION': 'mentiq-cache',
            'TIMEOUT': 300,
        }
    }

# Session Configuration
SESSION_ENGINE = 'django.contrib.sessions.backends.cached_db' if (REDIS_URL and USE_REMOTE_REDIS) else 'django.contrib.sessions.backends.cache'
SESSION_CACHE_ALIAS = 'default'

# Celery Configuration
CELERY_BROKER_URL = env.str('CELERY_BROKER_URL', 'redis://localhost:6379/1')
CELERY_RESULT_BACKEND = env.str('CELERY_RESULT_BACKEND', 'redis://localhost:6379/2')
CELERY_ACCEPT_CONTENT = ['json']
CELERY_TASK_SERIALIZER = 'json'
CELERY_RESULT_SERIALIZER = 'json'
CELERY_TIMEZONE = TIME_ZONE
CELERY_ENABLE_UTC = True
CELERY_TASK_TRACK_STARTED = True
CELERY_TASK_TIME_LIMIT = 30 * 60  # 30 minutes
CELERY_BROKER_CONNECTION_RETRY_ON_STARTUP = False
CELERY_BROKER_CONNECTION_MAX_RETRIES = 1
CELERY_BROKER_TRANSPORT_OPTIONS = {'socket_timeout': 1, 'socket_connect_timeout': 1}
CELERY_RESULT_EXTENDED = True
CELERY_RESULT_BACKEND_ALWAYS_RETRY = False
CELERY_RESULT_BACKEND_MAX_RETRIES = 1

# Celery Beat Schedule
CELERY_BEAT_SCHEDULER = 'django_celery_beat.schedulers:DatabaseScheduler'

# Periodic tasks
from celery.schedules import crontab
CELERY_BEAT_SCHEDULE = {
    # Sync Gmail inbox every 10 minutes
    'sync-gmail-inbox': {
        'task': 'apps.emails.tasks.fetch_inbox_task',
        'schedule': crontab(minute='*/10'),
    },
}

# Jitsi Configuration (Live Streaming)
JITSI_DOMAIN = env.str('JITSI_DOMAIN', 'meet.jit.si')
JITSI_APP_ID = env.str('JITSI_APP_ID', '')
JITSI_SECRET = env.str('JITSI_SECRET', '')

# Cloudinary Configuration
CLOUDINARY_STORAGE = {
    'CLOUD_NAME': env.str('CLOUDINARY_CLOUD_NAME', ''),
    'API_KEY': env.str('CLOUDINARY_API_KEY', ''),
    'API_SECRET': env.str('CLOUDINARY_API_SECRET', ''),
}

if env.bool('USE_CLOUDINARY', False):
    DEFAULT_FILE_STORAGE = 'cloudinary_storage.storage.MediaCloudinaryStorage'

# ─── Email Configuration (Gmail SMTP - Sending) ──────────────────
EMAIL_BACKEND = env.str('EMAIL_BACKEND', 'django.core.mail.backends.console.EmailBackend')
EMAIL_HOST = env.str('EMAIL_HOST', 'smtp.gmail.com')
EMAIL_PORT = env.int('EMAIL_PORT', 587)
EMAIL_USE_TLS = env.bool('EMAIL_USE_TLS', True)
EMAIL_HOST_USER = env.str('EMAIL_HOST_USER', '')
EMAIL_HOST_PASSWORD = env.str('EMAIL_HOST_PASSWORD', '')
DEFAULT_FROM_EMAIL = env.str('DEFAULT_FROM_EMAIL', 'MentiQ <noreply@mentiq.com>')
ADMIN_EMAIL = env.str('ADMIN_EMAIL', 'admin@mentiq.com')

# ─── Email Receiving (Gmail IMAP) ────────────────────────────────
IMAP_HOST = env.str('IMAP_HOST', 'imap.gmail.com')
IMAP_PORT = env.int('IMAP_PORT', 993)
IMAP_USE_SSL = env.bool('IMAP_USE_SSL', True)
IMAP_USER = env.str('IMAP_USER', '')
IMAP_PASSWORD = env.str('IMAP_PASSWORD', '')

# ─── EmailJS (Frontend Contact Forms) ────────────────────────────
EMAILJS_SERVICE_ID = env.str('EMAILJS_SERVICE_ID', '')
EMAILJS_TEMPLATE_ID = env.str('EMAILJS_TEMPLATE_ID', '')
EMAILJS_PUBLIC_KEY = env.str('EMAILJS_PUBLIC_KEY', '')

# Firebase Cloud Messaging (Push Notifications)
FCM_SERVER_KEY = env.str('FCM_SERVER_KEY', '')
# Stripe Configuration
STRIPE_PUBLIC_KEY = env.str('STRIPE_PUBLIC_KEY', '')
STRIPE_SECRET_KEY = env.str('STRIPE_SECRET_KEY', '')
STRIPE_WEBHOOK_SECRET = env.str('STRIPE_WEBHOOK_SECRET', '')

# Frontend URL (for payment redirects)
FRONTEND_URL = env.str('FRONTEND_URL', 'http://localhost:5173')

# File Upload Settings
MAX_UPLOAD_SIZE = env.int('MAX_UPLOAD_SIZE', 104857600)  # 100MB
ALLOWED_IMAGE_TYPES = ['jpg', 'jpeg', 'png', 'gif', 'webp']
ALLOWED_VIDEO_TYPES = ['mp4', 'mov', 'avi', 'mkv', 'webm']
ALLOWED_DOCUMENT_TYPES = ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'txt', 'zip']

# DRF Spectacular (API Documentation)
SPECTACULAR_SETTINGS = {
    'TITLE': 'MentiQ E-Learning API',
    'DESCRIPTION': 'Comprehensive API for MentiQ E-Learning Platform',
    'VERSION': '1.0.0',
    'SERVE_INCLUDE_SCHEMA': False,
    'SCHEMA_PATH_PREFIX': '/api/v1',
    'COMPONENT_SPLIT_REQUEST': True,
}

# Logging Configuration
LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'formatters': {
        'verbose': {
            'format': '{levelname} {asctime} {module} {process:d} {thread:d} {message}',
            'style': '{',
        },
        'simple': {
            'format': '{levelname} {message}',
            'style': '{',
        },
    },
    'filters': {
        'require_debug_true': {
            '()': 'django.utils.log.RequireDebugTrue',
        },
    },
    'handlers': {
        'console': {
            'level': 'INFO',
            'class': 'logging.StreamHandler',
            'formatter': 'simple'
        },
    },
    'root': {
        'handlers': ['console'],
        'level': 'INFO',
    },
    'loggers': {
        'django': {
            'handlers': ['console'],
            'level': env.str('LOG_LEVEL', 'INFO'),
            'propagate': False,
        },
        'django.request': {
            'handlers': ['console'],
            'level': 'ERROR',
            'propagate': False,
        },
        'celery': {
            'handlers': ['console'],
            'level': 'INFO',
            'propagate': False,
        },
    },
}

# Security Settings for Production
if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ('HTTP_X_FORWARDED_PROTO', 'https')
    SECURE_SSL_REDIRECT = True
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_BROWSER_XSS_FILTER = True
    SECURE_CONTENT_TYPE_NOSNIFF = True
    SECURE_HSTS_SECONDS = 31536000
    SECURE_HSTS_INCLUDE_SUBDOMAINS = True
    SECURE_HSTS_PRELOAD = True
    X_FRAME_OPTIONS = 'DENY'

# Create logs directory
LOGS_DIR = BASE_DIR / 'logs'
LOGS_DIR.mkdir(exist_ok=True)
