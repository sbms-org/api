import { DataSource } from 'typeorm';
import path from 'path';
import * as Entities from '../Entities';

export const dataSource = new DataSource({
  type: 'mysql',
  host: process.env.MYSQL_HOST,
  port: Number(process.env.MYSQL_PORT) || 3306,
  username: process.env.MYSQL_USER,
  password: process.env.MYSQL_PASS,
  database: process.env.MYSQL_DB,
  logging: process.env.NODE_ENV === 'production' ? ['error'] : ['error', 'schema', 'query'],
  synchronize: process.env.NODE_ENV === 'production' ? false : process.env.DB_SYNCHRONIZE === 'true',
  entities: Object.values(Entities),
  migrations: [path.join(__dirname, '../migrations/*.ts')],
  subscribers: [],
});
