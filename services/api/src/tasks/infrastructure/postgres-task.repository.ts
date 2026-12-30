import { Inject, Injectable } from '@nestjs/common';
import type { Pool, QueryResultRow } from 'pg';
import { PG_POOL } from '../../shared/database/database.constants';
import { TaskFactory } from '../domain/task.factory';
import type { TaskFilters, TaskPage, TaskRepository } from '../domain/task.repository';
import type { TaskEntity, TaskPriority, TaskStatus } from '../domain/task';

interface TaskRow extends QueryResultRow {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  user_id: string;
  created_at: Date;
  updated_at: Date;
  completed_at: Date | null;
}

@Injectable()
export class PostgresTaskRepository implements TaskRepository {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    private readonly factory: TaskFactory,
  ) {}

  async create(task: TaskEntity): Promise<void> {
    const value = task.toJSON();
    await this.pool.query(
      `INSERT INTO tasks
        (id, title, description, status, priority, user_id, created_at, updated_at, completed_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [value.id, value.title, value.description, value.status, value.priority, value.userId,
        value.createdAt, value.updatedAt, value.completedAt],
    );
  }

  async save(task: TaskEntity): Promise<void> {
    const value = task.toJSON();
    await this.pool.query(
      `UPDATE tasks SET title = $2, description = $3, status = $4, priority = $5,
        updated_at = $6, completed_at = $7 WHERE id = $1 AND user_id = $8`,
      [value.id, value.title, value.description, value.status, value.priority,
        value.updatedAt, value.completedAt, value.userId],
    );
  }

  async findByIdForUser(id: string, userId: string): Promise<TaskEntity | null> {
    const result = await this.pool.query<TaskRow>(
      'SELECT * FROM tasks WHERE id = $1 AND user_id = $2',
      [id, userId],
    );
    return result.rows[0] ? this.toEntity(result.rows[0]) : null;
  }

  async listForUser(userId: string, filters: TaskFilters): Promise<TaskPage> {
    const conditions = ['user_id = $1'];
    const values: unknown[] = [userId];
    if (filters.status) {
      values.push(filters.status);
      conditions.push(`status = $${values.length}`);
    }
    if (filters.priority) {
      values.push(filters.priority);
      conditions.push(`priority = $${values.length}`);
    }
    const where = conditions.join(' AND ');
    const count = await this.pool.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total FROM tasks WHERE ${where}`,
      values,
    );
    const offset = (filters.page - 1) * filters.limit;
    const result = await this.pool.query<TaskRow>(
      `SELECT * FROM tasks WHERE ${where} ORDER BY created_at DESC, id DESC
       LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, filters.limit, offset],
    );
    return { data: result.rows.map((row) => this.toEntity(row)), total: Number(count.rows[0]?.total ?? 0) };
  }

  async listAll(): Promise<TaskEntity[]> {
    const result = await this.pool.query<TaskRow>('SELECT * FROM tasks ORDER BY created_at ASC, id ASC');
    return result.rows.map((row) => this.toEntity(row));
  }

  async deleteForUser(id: string, userId: string): Promise<boolean> {
    const result = await this.pool.query('DELETE FROM tasks WHERE id = $1 AND user_id = $2', [id, userId]);
    return result.rowCount === 1;
  }

  private toEntity(row: TaskRow): TaskEntity {
    return this.factory.reconstitute({
      id: row.id,
      title: row.title,
      description: row.description,
      status: row.status,
      priority: row.priority,
      userId: row.user_id,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
      completedAt: row.completed_at?.toISOString() ?? null,
    });
  }
}
