const express = require('express');
const path = require('path');
const pool = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Khoi tao bang; giu nguyen du lieu dang co
async function initDatabase() {
    await pool.query(`
        CREATE TABLE IF NOT EXISTS tasks (
            id SERIAL PRIMARY KEY,
            title VARCHAR(255) NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    `);

    await pool.query(`
        ALTER TABLE tasks
        ADD COLUMN IF NOT EXISTS completed BOOLEAN NOT NULL DEFAULT FALSE
    `);

    console.log('Da cap nhat bang tasks thanh cong!');
}

function parseTaskId(value) {
    const id = Number(value);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
}

// Truy van toan bo cong viec
app.get('/api/tasks', async (req, res) => {
    try {
        const result = await pool.query(
            'SELECT * FROM tasks ORDER BY id DESC'
        );
        res.json(result.rows);
    } catch (error) {
        console.error('Loi lay cong viec:', error);
        res.status(500).json({ message: 'Loi lay cong viec' });
    }
});

// Xuat toan bo cong viec tu PostgreSQL thanh file CSV
function escapeCSV(value) {
    let text = String(value ?? '');

    // Ngan Excel/phan mem bang tinh thuc thi cong thuc tu du lieu nguoi dung
    // Kiem tra sau khoang trang, BOM hoac ky tu dieu khien o dau chuoi.
    if (/^[\s\uFEFF]*[=+\-@]/u.test(text) || /^[\t\r\n]/u.test(text)) {
        text = "'" + text;
    }

    return '"' + text.replace(/"/g, '""') + '"';
}

app.get('/api/tasks/export', async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT id, title, completed, created_at
            FROM tasks
            ORDER BY id DESC
        `);

        const header = ['ID', 'Ten cong viec', 'Trang thai', 'Ngay tao'];
        const rows = result.rows.map(task => [
            task.id,
            task.title,
            task.completed ? 'Da hoan thanh' : 'Chua hoan thanh',
            task.created_at ? new Date(task.created_at).toISOString() : ''
        ]);

        const csv = '\uFEFF' + [header, ...rows]
            .map(row => row.map(escapeCSV).join(','))
            .join('\r\n') + '\r\n';

        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="taskflow-tasks.csv"');
        res.setHeader('Cache-Control', 'no-store');
        res.send(csv);
    } catch (error) {
        console.error('Loi xuat CSV:', error);
        res.status(500).json({ message: 'Loi xuat du lieu' });
    }
});

// Them cong viec
app.post('/api/tasks', async (req, res) => {
    try {
        const { title } = req.body ?? {};
        if (typeof title !== 'string' || !title.trim() || title.trim().length > 255) {
            return res.status(400).json({
                message: 'Ten cong viec phai tu 1 den 255 ky tu'
            });
        }

        const result = await pool.query(
            'INSERT INTO tasks (title) VALUES ($1) RETURNING *',
            [title.trim()]
        );
        res.status(201).json(result.rows[0]);
    } catch (error) {
        console.error('Loi them cong viec:', error);
        res.status(500).json({ message: 'Loi them cong viec' });
    }
});

// Dao trang thai hoan thanh
app.patch('/api/tasks/:id/complete', async (req, res) => {
    try {
        const id = parseTaskId(req.params.id);
        if (id === null) return res.status(400).json({ message: 'ID khong hop le' });

        const result = await pool.query(
            'UPDATE tasks SET completed = NOT completed WHERE id = $1 RETURNING *',
            [id]
        );
        if (!result.rowCount) {
            return res.status(404).json({ message: 'Khong tim thay cong viec' });
        }
        res.json(result.rows[0]);
    } catch (error) {
        console.error('Loi cap nhat trang thai:', error);
        res.status(500).json({ message: 'Loi cap nhat trang thai' });
    }
});

// Chinh sua ten cong viec
app.put('/api/tasks/:id', async (req, res) => {
    try {
        const id = parseTaskId(req.params.id);
        const { title } = req.body ?? {};
        if (id === null) return res.status(400).json({ message: 'ID khong hop le' });
        if (typeof title !== 'string' || !title.trim() || title.trim().length > 255) {
            return res.status(400).json({
                message: 'Ten cong viec phai tu 1 den 255 ky tu'
            });
        }

        const result = await pool.query(
            'UPDATE tasks SET title = $1 WHERE id = $2 RETURNING *',
            [title.trim(), id]
        );
        if (!result.rowCount) {
            return res.status(404).json({ message: 'Khong tim thay cong viec' });
        }
        res.json(result.rows[0]);
    } catch (error) {
        console.error('Loi chinh sua cong viec:', error);
        res.status(500).json({ message: 'Loi chinh sua cong viec' });
    }
});

// Xoa cong viec
app.delete('/api/tasks/:id', async (req, res) => {
    try {
        const id = parseTaskId(req.params.id);
        if (id === null) return res.status(400).json({ message: 'ID khong hop le' });

        const result = await pool.query(
            'DELETE FROM tasks WHERE id = $1 RETURNING *',
            [id]
        );
        if (!result.rowCount) {
            return res.status(404).json({ message: 'Khong tim thay cong viec' });
        }
        res.json({ message: 'Da xoa cong viec thanh cong' });
    } catch (error) {
        console.error('Loi xoa cong viec:', error);
        res.status(500).json({ message: 'Loi xoa cong viec' });
    }
});

initDatabase()
    .then(() => {
        app.listen(PORT, '0.0.0.0', () => {
            console.log('Server dang chay tai port ' + PORT);
        });
    })
    .catch(error => {
        console.error('Khong the khoi tao database:', error);
        process.exit(1);
    });
