"""
Idempotent management command to seed rich showcase courses, video lectures,
assignments, quizzes, and recorded/live sessions for professor demonstrations.
"""
from datetime import timedelta
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from apps.assignments.models import Assignment
from apps.courses.models import Course
from apps.enrollments.models import Enrollment
from apps.lessons.models import Lesson
from apps.live_classes.models import LiveClass
from apps.offline.models import MicroLesson
from apps.payments.models import ensure_default_premium_plans
from apps.progress.models import CourseProgress, LessonProgress
from apps.quizzes.models import Quiz, QuizQuestion

User = get_user_model()

DEMO_CURRICULUM = [
    {
        'title': 'Python Programming & Data Science',
        'description': (
            'Master Python fundamentals, NumPy vectorization, Pandas DataFrames, and '
            'exploratory data visualization with hands-on datasets.'
        ),
        'category': 'computer_science',
        'level': 'beginner',
        'duration': '6 weeks',
        'teacher_email': 'dr.sharma@mentiq.edu',
        'is_featured': True,
        'recording_url': 'https://www.youtube.com/watch?v=rfscVS0vtbw',
        'live_status': 'live',
        'lessons': [
            (
                'Python Environment, Variables & Control Flow',
                'https://www.youtube.com/watch?v=rfscVS0vtbw',
                28,
                'Set up Python 3, explore dynamic typing, lists, dictionaries, functions, and clean modular scripting.',
            ),
            (
                'Numerical Computing with NumPy Arrays',
                'https://www.youtube.com/watch?v=ua-CiDNNj30',
                24,
                'Learn ndarray creation, slicing, vectorized math operations, and broadcasting for high-speed numerical workflows.',
            ),
            (
                'Data Wrangling with Pandas DataFrames',
                'https://www.youtube.com/watch?v=ua-CiDNNj30',
                30,
                'Load CSV/JSON datasets, handle missing values, perform groupby aggregations, and merge relational tables.',
            ),
            (
                'Exploratory Data Visualization Lab',
                'https://www.youtube.com/watch?v=rfscVS0vtbw',
                22,
                'Build clear visual narratives with distributions, correlation heatmaps, and publication-ready charts.',
            ),
        ],
        'assignments': [
            (
                'Lab 1: Exploratory Analysis of Student Performance Dataset',
                'Clean a raw CSV dataset using Pandas, compute summary statistics, and submit a notebook link summarizing 3 key trends.',
                7,
                100,
            ),
            (
                'Mini-Project: Automated Sales Insights CLI',
                'Write a Python module using NumPy & Pandas to ingest monthly revenue files and generate category breakdowns.',
                14,
                100,
            ),
        ],
        'quiz': {
            'title': 'Python & Data Science Checkup',
            'description': 'Verify your understanding of Python core structures, NumPy, and Pandas.',
            'questions': [
                ('Which library provides the DataFrame structure in Python?', 'NumPy', 'Pandas', 'Flask', 'Matplotlib', 'b'),
                ('What makes NumPy array operations faster than standard Python loops?', 'Vectorization in C', 'Global Interpreter Lock', 'Dynamic HTML', 'Manual garbage collection', 'a'),
                ('Which method aggregates rows by category in Pandas?', 'sort_index()', 'dropna()', 'groupby()', 'describe()', 'c'),
            ],
        },
    },
    {
        'title': 'Machine Learning & Neural Networks',
        'description': (
            'Understand supervised & unsupervised learning, gradient descent, regularization, '
            'and deep neural networks from mathematical intuition to implementation.'
        ),
        'category': 'technology',
        'level': 'intermediate',
        'duration': '8 weeks',
        'teacher_email': 'dr.sharma@mentiq.edu',
        'is_featured': True,
        'recording_url': 'https://www.youtube.com/watch?v=aircAruvnKk',
        'live_status': 'scheduled',
        'lessons': [
            (
                'How Neural Networks Learn: Weights & Activations',
                'https://www.youtube.com/watch?v=aircAruvnKk',
                20,
                'Build visual intuition for neurons, layers, sigmoid/ReLU activations, and forward propagation.',
            ),
            (
                'Supervised Learning & Linear Regression',
                'https://www.youtube.com/watch?v=GwIo3gDZCVQ',
                32,
                'Formulate loss functions, minimize MSE via gradient descent, and evaluate generalization with train/test splits.',
            ),
            (
                'Classification, Decision Trees & Model Metrics',
                'https://www.youtube.com/watch?v=GwIo3gDZCVQ',
                27,
                'Compare logistic regression, random forests, precision, recall, F1-score, and ROC-AUC curves.',
            ),
            (
                'Backpropagation & Regularization Techniques',
                'https://www.youtube.com/watch?v=aircAruvnKk',
                26,
                'Prevent overfitting using L2 weight decay, dropout, cross-validation, and learning-rate tuning.',
            ),
        ],
        'assignments': [
            (
                'Lab 1: House Price Prediction with Ridge Regression',
                'Train Linear and Ridge Regression pipelines in Scikit-Learn and compare RMSE across 5-fold cross-validation.',
                6,
                100,
            ),
            (
                'Lab 2: Handwritten Digit Classifier Evaluation',
                'Implement a multi-layer perceptron classifier, plot its confusion matrix, and analyze misclassified digits.',
                15,
                100,
            ),
        ],
        'quiz': {
            'title': 'Machine Learning Foundations Quiz',
            'description': 'Assess core ML concepts including optimization, evaluation metrics, and neural architectures.',
            'questions': [
                ('Which algorithm updates weights iteratively using the negative gradient of the loss?', 'Gradient Descent', 'K-Means', 'QuickSort', 'Breadth-First Search', 'a'),
                ('Which metric is best suited for imbalanced binary classification?', 'Accuracy alone', 'F1-Score', 'Mean Absolute Error', 'R-Squared', 'b'),
                ('Dropout primarily helps reduce what issue in neural networks?', 'Underfitting', 'Overfitting', 'Disk latency', 'Tokenization', 'b'),
            ],
        },
    },
    {
        'title': 'Modern Full-Stack Web Development',
        'description': (
            'Design responsive React UIs, RESTful Django APIs, JWT authentication flows, '
            'and production-grade PostgreSQL schemas.'
        ),
        'category': 'technology',
        'level': 'intermediate',
        'duration': '8 weeks',
        'teacher_email': 'prof.kapoor@mentiq.edu',
        'is_featured': True,
        'recording_url': 'https://www.youtube.com/watch?v=bMknfKXIFA8',
        'live_status': 'scheduled',
        'lessons': [
            (
                'Modern JavaScript ES6+ & Async Patterns',
                'https://www.youtube.com/watch?v=PkZNo7MFNFg',
                25,
                'Review destructuring, promises, async/await, closures, and ES module architecture for web apps.',
            ),
            (
                'React Components, Hooks & State Architecture',
                'https://www.youtube.com/watch?v=bMknfKXIFA8',
                34,
                'Build composable UI components with useState, useEffect, useMemo, and unidirectional data flow.',
            ),
            (
                'Building Secure REST APIs with Django',
                'https://www.youtube.com/watch?v=F5mRW0jo-U4',
                31,
                'Model relational schemas, write serializers and APIViews, and enforce role-based access control.',
            ),
            (
                'Integrating React Frontend & JWT Auth',
                'https://www.youtube.com/watch?v=Ke90Tje7VS0',
                23,
                'Wire Axios interceptors, refresh tokens, protected routes, and clean loading/error states.',
            ),
        ],
        'assignments': [
            (
                'Assignment 1: Interactive Task Board in React',
                'Build a responsive React board supporting create, filter, and completion state using hooks and clean CSS.',
                8,
                100,
            ),
            (
                'Assignment 2: Authenticated Course Review API',
                'Implement a Django REST endpoint with serializer validation and pagination for course feedback submissions.',
                16,
                100,
            ),
        ],
        'quiz': {
            'title': 'Full-Stack Web Engineering Quiz',
            'description': 'Test React hooks, HTTP semantics, and Django REST architecture.',
            'questions': [
                ('Which React hook synchronizes a component with an external API or subscription?', 'useRef', 'useEffect', 'useId', 'useReducer', 'b'),
                ('Which HTTP status code indicates an authenticated user lacks permission for a resource?', '200 OK', '201 Created', '403 Forbidden', '404 Not Found', 'c'),
                ('In Django REST Framework, what component validates and serializes model data?', 'Serializer', 'Middleware', 'Migration', 'Template', 'a'),
            ],
        },
    },
    {
        'title': 'Data Analytics, SQL & Visualization',
        'description': (
            'Query large relational databases with SQL joins and window functions, '
            'and translate analytical findings into executive dashboards.'
        ),
        'category': 'computer_science',
        'level': 'beginner',
        'duration': '5 weeks',
        'teacher_email': 'dr.sharma@mentiq.edu',
        'is_featured': False,
        'recording_url': 'https://www.youtube.com/watch?v=HXV3zeQKqGY',
        'live_status': 'scheduled',
        'lessons': [
            (
                'Relational Modeling & SQL Foundations',
                'https://www.youtube.com/watch?v=HXV3zeQKqGY',
                26,
                'Design normalized tables with primary/foreign keys and master SELECT, WHERE, and ORDER BY queries.',
            ),
            (
                'JOINs, Subqueries & Aggregations',
                'https://www.youtube.com/watch?v=HXV3zeQKqGY',
                29,
                'Combine multi-table datasets with INNER/LEFT JOINs, GROUP BY, HAVING, and common table expressions.',
            ),
            (
                'Window Functions & Cohort Analytics',
                'https://www.youtube.com/watch?v=ua-CiDNNj30',
                24,
                'Compute running totals, moving averages, and student retention cohorts with RANK() and OVER().',
            ),
            (
                'Designing Actionable KPI Dashboards',
                'https://www.youtube.com/watch?v=ua-CiDNNj30',
                21,
                'Select the right visual encodings, avoid misleading axes, and present insights clearly to stakeholders.',
            ),
        ],
        'assignments': [
            (
                'SQL Lab: E-Learning Cohort & Revenue Queries',
                'Write 6 SQL queries using LEFT JOIN, CTEs, and window functions to calculate monthly active learners.',
                9,
                100,
            ),
            (
                'Case Study: KPI Executive Summary Brief',
                'Synthesize churn and completion metrics into a 1-page analytical brief with 3 recommended interventions.',
                18,
                100,
            ),
        ],
        'quiz': {
            'title': 'SQL & Data Analytics Quiz',
            'description': 'Evaluate SQL querying, joins, and analytical metrics.',
            'questions': [
                ('Which SQL clause filters groups created by GROUP BY?', 'WHERE', 'HAVING', 'ORDER BY', 'LIMIT', 'b'),
                ('What does LEFT JOIN guarantee when no match exists in the right table?', 'Drops left row', 'Throws error', 'Preserves left row with NULLs on right', 'Duplicates right rows', 'c'),
                ('Which SQL feature calculates ranks across partitions without collapsing rows?', 'Window Functions', 'TRUNCATE', 'PRIMARY KEY', 'DISTINCT', 'a'),
            ],
        },
    },
    {
        'title': 'Data Structures & Algorithms',
        'description': (
            'Build problem-solving mastery with arrays, linked lists, trees, graphs, '
            'dynamic programming, and asymptotic complexity analysis.'
        ),
        'category': 'computer_science',
        'level': 'intermediate',
        'duration': '7 weeks',
        'teacher_email': 'prof.kapoor@mentiq.edu',
        'is_featured': False,
        'recording_url': 'https://www.youtube.com/watch?v=8hly31xKli0',
        'live_status': 'scheduled',
        'lessons': [
            (
                'Big-O Complexity, Arrays & Two Pointers',
                'https://www.youtube.com/watch?v=8hly31xKli0',
                28,
                'Analyze time/space trade-offs and solve sliding-window and two-pointer array problems efficiently.',
            ),
            (
                'Stacks, Queues & Hash Tables',
                'https://www.youtube.com/watch?v=8hly31xKli0',
                25,
                'Implement monotonic stacks, BFS queues, and O(1) average lookup hash maps.',
            ),
            (
                'Trees, Binary Search & Graph Traversals',
                'https://www.youtube.com/watch?v=8hly31xKli0',
                33,
                'Traverse trees and graphs cleanly with DFS, BFS, topological sort, and shortest-path algorithms.',
            ),
            (
                'Recursion & Dynamic Programming Patterns',
                'https://www.youtube.com/watch?v=8hly31xKli0',
                35,
                'Convert overlapping subproblems from top-down memoization into bottom-up dynamic programming tables.',
            ),
        ],
        'assignments': [
            (
                'Problem Set 1: Trees & Graph Traversal',
                'Solve Level-Order Traversal, Course Schedule cycle detection, and Lowest Common Ancestor with Big-O proofs.',
                10,
                100,
            ),
            (
                'Problem Set 2: Dynamic Programming Benchmark',
                'Implement Coin Change and Longest Increasing Subsequence in O(N log N) or O(N*K) and submit test outputs.',
                19,
                100,
            ),
        ],
        'quiz': {
            'title': 'Algorithms & Complexity Quiz',
            'description': 'Check asymptotic notation, traversals, and core data structure choices.',
            'questions': [
                ('What is the worst-case time complexity of Binary Search on a sorted array?', 'O(n)', 'O(log n)', 'O(n log n)', 'O(1)', 'b'),
                ('Which traversal guarantees shortest path in an unweighted graph?', 'Depth-First Search', 'Breadth-First Search', 'Preorder Traversal', 'Selection Sort', 'b'),
                ('What technique stores computed subproblem results to avoid redundant recursion?', 'Greedy swapping', 'Memoization', 'Sharding', 'Hashing collisions', 'b'),
            ],
        },
    },
    {
        'title': 'Artificial Intelligence & LLM Engineering',
        'description': (
            'Explore transformer architectures, prompt engineering, Retrieval-Augmented Generation (RAG), '
            'and evaluation strategies for modern AI systems.'
        ),
        'category': 'technology',
        'level': 'advanced',
        'duration': '6 weeks',
        'teacher_email': 'dr.sharma@mentiq.edu',
        'is_featured': False,
        'recording_url': 'https://www.youtube.com/watch?v=zjkBMFhNj_g',
        'live_status': 'scheduled',
        'lessons': [
            (
                'Inside Large Language Models & Tokens',
                'https://www.youtube.com/watch?v=zjkBMFhNj_g',
                30,
                'Understand next-token prediction, tokenization, context windows, and transformer scaling laws.',
            ),
            (
                'Structured Prompting & Function Calling',
                'https://www.youtube.com/watch?v=zjkBMFhNj_g',
                24,
                'Design reliable system instructions, few-shot exemplars, and schema-validated JSON outputs.',
            ),
            (
                'Embeddings & Retrieval-Augmented Generation',
                'https://www.youtube.com/watch?v=aircAruvnKk',
                29,
                'Chunk documents, index semantic vector embeddings, and ground LLM responses in verified citations.',
            ),
            (
                'Evaluating Safety, Latency & Hallucinations',
                'https://www.youtube.com/watch?v=zjkBMFhNj_g',
                22,
                'Build automated eval suites to measure faithfulness, relevance, and guardrails in production.',
            ),
        ],
        'assignments': [
            (
                'Lab 1: Build a Course Q&A RAG Prototype',
                'Chunk lecture transcripts into embeddings and design a retrieval prompt that cites exact module numbers.',
                11,
                100,
            ),
            (
                'Lab 2: LLM Evaluation & Rubric Report',
                'Compare zero-shot vs few-shot prompting on 15 test cases and report accuracy and hallucination rates.',
                20,
                100,
            ),
        ],
        'quiz': {
            'title': 'LLM Engineering & RAG Quiz',
            'description': 'Assess core generative AI engineering concepts.',
            'questions': [
                ('What does RAG stand for in applied LLM systems?', 'Rapid Array Graph', 'Retrieval-Augmented Generation', 'Random Activation Gate', 'Recursive Agent Grid', 'b'),
                ('Why are semantic vector embeddings used in RAG pipelines?', 'To compress CSS', 'To retrieve contextually similar passages', 'To replace HTTPS', 'To sort SQL integer IDs', 'b'),
                ('Which technique reduces ungrounded claims in LLM answers?', 'Grounding responses in retrieved sources', 'Removing validation checks', 'Increasing random noise', 'Ignoring context windows', 'a'),
            ],
        },
    },
    {
        'title': 'Cloud Computing & DevOps Foundations',
        'description': (
            'Containerize applications with Docker, automate CI/CD workflows, '
            'and manage scalable cloud deployments reliably.'
        ),
        'category': 'technology',
        'level': 'intermediate',
        'duration': '5 weeks',
        'teacher_email': 'prof.kapoor@mentiq.edu',
        'is_featured': False,
        'recording_url': 'https://www.youtube.com/watch?v=pg19Z8LL06w',
        'live_status': 'scheduled',
        'lessons': [
            (
                'Containers & Docker Architecture Explained',
                'https://www.youtube.com/watch?v=pg19Z8LL06w',
                27,
                'Learn images, containers, Dockerfiles, layer caching, and how containers differ from virtual machines.',
            ),
            (
                'Multi-Service Apps with Docker Compose',
                'https://www.youtube.com/watch?v=pg19Z8LL06w',
                23,
                'Orchestrate web backends, PostgreSQL databases, and Redis caches on isolated local networks.',
            ),
            (
                'CI/CD Pipelines & Automated Testing',
                'https://www.youtube.com/watch?v=F5mRW0jo-U4',
                22,
                'Automate linting, unit tests, security checks, and zero-downtime builds on every pull request.',
            ),
            (
                'Observability, Health Checks & Rollbacks',
                'https://www.youtube.com/watch?v=pg19Z8LL06w',
                20,
                'Configure structured logs, liveness probes, environment secrets, and safe release rollbacks.',
            ),
        ],
        'assignments': [
            (
                'Lab 1: Multi-Stage Dockerfile Optimization',
                'Package a Django/React service using a multi-stage Dockerfile and document image size reduction.',
                12,
                100,
            ),
            (
                'Lab 2: GitHub Actions CI Workflow Spec',
                'Author a CI pipeline that installs dependencies, executes tests, and fails cleanly on lint errors.',
                21,
                100,
            ),
        ],
        'quiz': {
            'title': 'Containers & DevOps Quiz',
            'description': 'Check understanding of Docker, CI/CD, and cloud reliability.',
            'questions': [
                ('Which file defines the instructions to build a Docker image?', 'requirements.txt', 'Dockerfile', 'package.json', 'migrations.py', 'b'),
                ('Why are multi-stage Docker builds used in production?', 'To reduce final image size and exclude build tools', 'To disable caching', 'To duplicate secrets', 'To skip testing', 'a'),
                ('What does CI stand for in DevOps?', 'Cloud Index', 'Continuous Integration', 'Container Isolation', 'Cache Invalidation', 'b'),
            ],
        },
    },
    {
        'title': 'Database Management Systems (DBMS)',
        'description': (
            'Study relational algebra, normalization (1NF-BCNF), B-Tree indexing, '
            'ACID transactions, and query optimization.'
        ),
        'category': 'computer_science',
        'level': 'beginner',
        'duration': '5 weeks',
        'teacher_email': 'dr.sharma@mentiq.edu',
        'is_featured': False,
        'recording_url': 'https://www.youtube.com/watch?v=HXV3zeQKqGY',
        'live_status': 'scheduled',
        'lessons': [
            (
                'Entity-Relationship Modeling & Schema Design',
                'https://www.youtube.com/watch?v=HXV3zeQKqGY',
                24,
                'Translate real-world business rules into ER diagrams, cardinalities, and relational schemas.',
            ),
            (
                'Normalization Forms (1NF, 2NF, 3NF, BCNF)',
                'https://www.youtube.com/watch?v=HXV3zeQKqGY',
                26,
                'Eliminate update, insertion, and deletion anomalies by decomposing functional dependencies.',
            ),
            (
                'B-Tree Indexing & Query Execution Plans',
                'https://www.youtube.com/watch?v=HXV3zeQKqGY',
                28,
                'Inspect EXPLAIN ANALYZE outputs and design composite indexes for fast analytical lookups.',
            ),
            (
                'Transactions, ACID Guarantees & Concurrency',
                'https://www.youtube.com/watch?v=HXV3zeQKqGY',
                25,
                'Understand atomicity, isolation levels, deadlocks, and write-ahead logging in PostgreSQL.',
            ),
        ],
        'assignments': [
            (
                'DBMS Lab 1: University Schema Normalization to BCNF',
                'Normalize an unnormalized registration table step-by-step from 1NF through BCNF with functional dependencies.',
                13,
                100,
            ),
            (
                'DBMS Lab 2: Index Tuning & EXPLAIN Benchmark',
                'Benchmark query plans before and after adding a composite index on a 100k-row enrollment table.',
                22,
                100,
            ),
        ],
        'quiz': {
            'title': 'DBMS Core Concepts Quiz',
            'description': 'Verify normalization, ACID transactions, and indexing concepts.',
            'questions': [
                ('What does the "A" in ACID transactions stand for?', 'Asynchronous', 'Atomicity', 'Aggregation', 'Availability', 'b'),
                ('Which normal form removes transitive dependencies among non-key attributes?', '1NF', '2NF', '3NF', 'Unnormalized', 'c'),
                ('Which data structure powers default indexes in PostgreSQL?', 'B-Tree', 'Queue', 'Stack', 'Undirected Graph', 'a'),
            ],
        },
    },
]


class Command(BaseCommand):
    help = 'Seed realistic demo courses, video lectures, assignments, quizzes, and recordings for demonstration.'

    def add_arguments(self, parser):
        parser.add_argument(
            '--no-enroll',
            action='store_true',
            help='Do not auto-enroll existing students with 0 enrollments into starter demo courses.',
        )

    @transaction.atomic
    def handle(self, *args, **options):
        ensure_default_premium_plans()

        teachers = {}
        teacher_specs = [
            ('dr.sharma@mentiq.edu', 'Dr. Aarav Sharma'),
            ('prof.kapoor@mentiq.edu', 'Prof. Meera Kapoor'),
        ]
        for email, name in teacher_specs:
            teacher = User.objects.filter(email=email).first()
            if not teacher:
                teacher = User.objects.create_user(
                    email=email,
                    password='MentiQDemo@2026!',
                    name=name,
                    role='teacher',
                )
            teachers[email] = teacher

        now = timezone.now()
        counts = {'courses': 0, 'lessons': 0, 'micro_lessons': 0, 'assignments': 0, 'quizzes': 0, 'live_classes': 0}

        created_courses = []
        for idx, spec in enumerate(DEMO_CURRICULUM):
            teacher = teachers[spec['teacher_email']]
            course, _ = Course.objects.update_or_create(
                title=spec['title'],
                defaults={
                    'teacher': teacher,
                    'description': spec['description'],
                    'category': spec['category'],
                    'level': spec['level'],
                    'duration': spec['duration'],
                    'is_published': True,
                    'is_featured': spec['is_featured'],
                    'is_free': True,
                    'price': 0.00,
                    'grade_level': None,
                    'is_deleted': False,
                },
            )
            created_courses.append(course)
            counts['courses'] += 1

            for seq, (l_title, l_video, l_dur, l_content) in enumerate(spec['lessons'], start=1):
                lesson, _ = Lesson.objects.update_or_create(
                    course=course,
                    sequence_number=seq,
                    defaults={
                        'title': l_title,
                        'description': f'Video Lecture {seq} • {course.title}',
                        'content': l_content,
                        'video_url': l_video,
                        'file_type': Lesson.FileTypeChoices.VIDEO,
                        'duration': l_dur,
                        'is_deleted': False,
                    },
                )
                counts['lessons'] += 1

                MicroLesson.objects.update_or_create(
                    lesson=lesson,
                    defaults={
                        'compressed_video_url': l_video,
                        'summary_text': l_content,
                        'file_size_bytes': 12 * 1024 * 1024,
                        'duration_seconds': l_dur * 60,
                        'compression_status': MicroLesson.CompressionStatus.COMPLETED,
                    },
                )
                counts['micro_lessons'] += 1

            for a_title, a_desc, due_days, points in spec['assignments']:
                Assignment.objects.update_or_create(
                    course=course,
                    title=a_title,
                    defaults={
                        'created_by': teacher,
                        'description': a_desc,
                        'due_date': now + timedelta(days=due_days),
                        'max_points': points,
                        'is_published': True,
                    },
                )
                counts['assignments'] += 1

            quiz_spec = spec['quiz']
            quiz, _ = Quiz.objects.update_or_create(
                course=course,
                title=quiz_spec['title'],
                defaults={
                    'description': quiz_spec['description'],
                    'duration': 15,
                    'passing_score': 60,
                    'is_published': True,
                },
            )
            counts['quizzes'] += 1
            for q_seq, (q_text, opt_a, opt_b, opt_c, opt_d, ans) in enumerate(quiz_spec['questions'], start=1):
                QuizQuestion.objects.update_or_create(
                    quiz=quiz,
                    sequence_number=q_seq,
                    defaults={
                        'question_text': q_text,
                        'option_a': opt_a,
                        'option_b': opt_b,
                        'option_c': opt_c,
                        'option_d': opt_d,
                        'correct_answer': ans,
                    },
                )

            LiveClass.objects.update_or_create(
                channel_name=f'demo-rec-course-{idx + 1}',
                defaults={
                    'teacher': teacher,
                    'course': course,
                    'title': f'{course.title} — Recorded Review Lecture',
                    'description': 'Recorded Q&A walkthrough and concept recap available on all plans.',
                    'scheduled_at': now - timedelta(days=idx + 1),
                    'status': LiveClass.StatusChoices.ENDED,
                    'recording_url': spec['recording_url'],
                },
            )
            LiveClass.objects.update_or_create(
                channel_name=f'demo-live-course-{idx + 1}',
                defaults={
                    'teacher': teacher,
                    'course': course,
                    'title': f'{course.title} — Live Doubt Clearing',
                    'description': 'Interactive live workshop for MentiQ Pro & Ultimate members.',
                    'scheduled_at': now + timedelta(hours=(idx + 1) * 6),
                    'status': spec['live_status'],
                    'recording_url': '',
                },
            )
            counts['live_classes'] += 2

        enrolled_students = 0
        if not options.get('no_enroll'):
            for student in User.objects.filter(role='student'):
                if Enrollment.objects.filter(student=student, is_active=True).exists():
                    continue
                for c_idx, course in enumerate(created_courses[:3]):
                    Enrollment.objects.get_or_create(
                        student=student,
                        course=course,
                        defaults={'is_active': True},
                    )
                    first_lesson = course.lessons.order_by('sequence_number').first()
                    if first_lesson and c_idx == 0:
                        LessonProgress.objects.get_or_create(
                            student=student,
                            lesson=first_lesson,
                            defaults={'completed': True, 'completed_at': now, 'time_spent': 900},
                        )
                    cp, _ = CourseProgress.objects.get_or_create(student=student, course=course)
                    cp.recalculate()
                enrolled_students += 1

        self.stdout.write(self.style.SUCCESS(
            f"Demo showcase ready: {counts['courses']} courses, {counts['lessons']} video lectures, "
            f"{counts['assignments']} assignments, {counts['quizzes']} quizzes, "
            f"{counts['live_classes']} classroom sessions, {enrolled_students} students pre-enrolled in 3 starter courses."
        ))
