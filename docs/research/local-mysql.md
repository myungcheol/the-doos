# T048 로컬 MySQL 운영

MySQL 8.4 LTS를 PostgreSQL과 별도 서비스·볼륨으로 추가했다. 전환 중에는 기존 PostgreSQL 컨테이너와 `jokbo-local_postgres-data` 볼륨을 보존한다. 현재 `compose.yaml`에는 두 서비스가 함께 있으므로 새 MySQL만 시작하려면 서비스 이름 `mysql`을 명시한다. 앱 연결 변경과 족보 스키마 적용은 후속 티켓이다.

## 처음 시작할 때

`.env.mysql.example`의 MySQL 항목을 저장소 루트 `.env`에 추가하고 두 비밀번호를 각각 정한다. 기존 `.env`의 PostgreSQL 설정은 지우거나 덮어쓰지 않는다. `.env`는 Git에 올리지 않는다.

```bash
docker compose config --quiet
docker compose up -d mysql
docker compose ps mysql
```

MySQL 포트는 기본 `127.0.0.1:3306`에만 열린다. 다른 프로그램이 3306을 사용 중이면 `.env`의 `MYSQL_PORT`를 바꾼다. `MYSQL_DATABASE`와 `MYSQL_USER`는 빈 MySQL 볼륨의 최초 초기화 때 적용된다. 이미 초기화된 볼륨의 계정이나 비밀번호를 환경 변수 변경만으로 수정할 수 없다.

## 상태·중지·재시작

```bash
docker compose ps mysql
docker compose exec -T mysql sh -c 'mysqladmin ping -h 127.0.0.1 -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" --silent'
docker compose stop mysql
docker compose start mysql
```

`docker compose stop mysql`은 데이터를 지우지 않는다. MySQL은 `jokbo-local_mysql-data` 볼륨을 사용하며 PostgreSQL 데이터 볼륨과 분리돼 있다. 전환 중에는 `docker compose down -v`나 `docker volume rm`을 쓰지 않는다. 특히 기존 PostgreSQL 볼륨은 계속 보존한다.

## 새 빈 볼륨에서 독립 확인

테스트 포트 충돌을 피하고 본 개발 볼륨을 건드리지 않도록 별도 Compose 프로젝트 이름으로 실행한다. 실제 암호는 명령행에 쓰지 말고 별도 env 파일을 사용한다.

```bash
docker compose -p mysql-check --env-file .env --env-file .env.mysql.example up -d mysql
docker compose -p mysql-check --env-file .env --env-file .env.mysql.example ps mysql
docker compose -p mysql-check --env-file .env --env-file .env.mysql.example exec -T mysql sh -c 'mysqladmin ping -h 127.0.0.1 -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" --silent'
docker compose -p mysql-check --env-file .env --env-file .env.mysql.example stop mysql
docker compose -p mysql-check --env-file .env --env-file .env.mysql.example start mysql
docker compose -p mysql-check --env-file .env --env-file .env.mysql.example exec -T mysql sh -c 'mysql -u"$MYSQL_USER" -p"$MYSQL_PASSWORD" "$MYSQL_DATABASE" -Nse "SELECT DATABASE()"'
docker compose -p mysql-check --env-file .env --env-file .env.mysql.example down -v
```

마지막 `down -v`는 격리 검증용 `mysql-check` 프로젝트에만 실행한다. 실제 MySQL/PostgreSQL 개발 볼륨에는 적용하지 않는다.
