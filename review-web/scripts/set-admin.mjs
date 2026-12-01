import {execFileSync} from 'node:child_process';
import {reviewDB} from '../lib/review-db.js';
import {setAdmin} from '../lib/admin-account.mjs';

const email = process.argv[2];
if (!email) {console.error('사용법: node scripts/set-admin.mjs EMAIL'); process.exit(1);}
// getpass reads /dev/tty without echo. The password never appears in argv,
// shell history, environment variables, or console output.
const password = execFileSync('python3', ['-c', 'import getpass,sys; a=getpass.getpass("비밀번호: "); b=getpass.getpass("다시 입력: "); sys.exit("비밀번호가 다릅니다.") if a != b else sys.stdout.write(a)'], {stdio:['inherit','pipe','inherit'],encoding:'utf8'});
const database = reviewDB();
try {console.log('관리자 설정 완료:', await setAdmin(database,email,password));}
catch (error) {console.error(error.message);process.exitCode=1;}
finally {await database.end();}
