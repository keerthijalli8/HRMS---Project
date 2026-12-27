"""Direct regression coverage for the original database diagnostic defect."""

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker


def test_empty_database_diagnostic_reports_uninitialized_schema(tmp_path, monkeypatch, capsys):
    try:
        from backend import check_db_connection
    except ModuleNotFoundError:
        import check_db_connection

    engine = create_engine(f"sqlite:///{(tmp_path / 'fresh.sqlite').as_posix()}")
    monkeypatch.setattr(check_db_connection, "SessionLocal", sessionmaker(bind=engine))

    check_db_connection.main()

    output = capsys.readouterr().out
    assert "Database schema is not initialized." in output
    assert "OperationalError" in output

