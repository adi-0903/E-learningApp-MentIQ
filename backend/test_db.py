import psycopg2
from environs import Env


def main():
    env = Env()
    env.read_env()

    db_url = env.str('DATABASE_URL', '')
    if not db_url:
        print("DATABASE_URL is not set.")
        return

    host_part = db_url.split('@')[1] if '@' in db_url else db_url
    print(f"Connecting to: {host_part}")

    try:
        conn = psycopg2.connect(db_url)
        print("Connection successful!")
        cur = conn.cursor()
        cur.execute("SELECT version();")
        print(cur.fetchone())
        cur.close()
        conn.close()
    except Exception as e:
        print(f"Connection failed: {e}")


if __name__ == '__main__':
    main()
