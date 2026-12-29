import { supabase } from './supabaseClient.js';
import { mergeGarden } from './cloudSync.js';

function toDbStudent(s, uid) { return { id: s.id, user_id: uid, name: s.name, student_phone: s.phone || null, parent_phone: s.parentPhone || null, telemost_link: s.telemostLink || null, yandex_board_link: s.yandexBoardLink || null, subject: s.subject, second_subject: s.secondSubject || null, grade: s.grade || '', price_1: Number(s.price || 0), price_2: Number(s.priceSecond || 0), duration_1: Number(s.duration || 60), duration_2: Number(s.durationSecond || 60), notes: s.notes || null }; }
function toDbLesson(l, uid) { return { id: l.id, user_id: uid, student_id: l.studentId, series_id: l.recurrenceId || null, lesson_date: l.date, start_time: l.time, duration: Number(l.duration || 60), subject: l.subject, topic: l.topic || null, lesson_result: l.comment || null, next_plan: l.nextPlan || null, status: l.status === 'completed' ? 'Проведено' : l.status === 'cancelled' ? 'Отменено' : l.status === 'planned' ? 'Запланировано' : l.status === 'rescheduled' ? 'Перенесено' : l.status, repeat_enabled: false, repeat_until: null, repeat_day_of_week: null }; }
function toDbHomework(h, uid) { return { id: h.id, user_id: uid, student_id: h.studentId, lesson_id: h.lessonId || null, subject: h.subject, text: String(h.text || ''), deadline: h.due || null, status: h.status === 'done' ? 'Выполнено' : h.status === 'not_done' ? 'Не выполнено' : h.status === 'archived' ? 'Выполнено' : 'Ожидает', archived: h.status === 'archived' }; }
function toDbPayment(pay, uid) { return { id: pay.id, user_id: uid, student_id: pay.studentId || null, lesson_id: pay.lessonId || null, payment_date: pay.date, amount: Number(pay.amount || 0), category: pay.category || 'Урок', status: pay.status === 'paid' ? 'Оплачено' : 'Не оплачено', comment: pay.comment || null }; }
function fromDbStudent(s) { return { id: s.id, name: s.name, phone: s.student_phone || '', parentPhone: s.parent_phone || '', telemostLink: s.telemost_link || '', yandexBoardLink: s.yandex_board_link || '', subject: s.subject, secondSubject: s.second_subject || '', grade: s.grade || '', price: Number(s.price_1 || 0), priceSecond: Number(s.price_2 || 0), duration: Number(s.duration_1 || 60), durationSecond: Number(s.duration_2 || 60), notes: s.notes || '' }; }
function fromDbLesson(l) { return { id: l.id, studentId: l.student_id, recurrenceId: l.series_id || null, date: l.lesson_date, time: String(l.start_time).slice(0,5), duration: Number(l.duration || 60), subject: l.subject, topic: l.topic || '', comment: l.lesson_result || '', nextPlan: l.next_plan || '', status: l.status === 'Проведено' ? 'completed' : l.status === 'Отменено' ? 'cancelled' : l.status === 'Перенесено' ? 'rescheduled' : 'planned' }; }
function fromDbHomework(h) { return { id: h.id, studentId: h.student_id, lessonId: h.lesson_id || null, subject: h.subject, text: h.text || '', due: h.deadline || '', status: h.archived ? 'archived' : h.status === 'Выполнено' ? 'done' : h.status === 'Не выполнено' ? 'not_done' : 'pending', attachments: [] }; }
function fromDbPayment(p) { return { id: p.id, studentId: p.student_id, lessonId: p.lesson_id, amount: Number(p.amount || 0), date: p.payment_date, status: p.status === 'Оплачено' ? 'paid' : 'unpaid', category: p.category || 'Урок', comment: p.comment || '' }; }

function dataUrlToBlob(dataUrl) {
  const [meta, data] = String(dataUrl).split(',');
  const mime = (meta.match(/data:([^;]+)/) || [,'application/octet-stream'])[1];
  const binary = atob(data || '');
  const bytes = new Uint8Array(binary.length);
  for (let i=0;i<binary.length;i++) bytes[i]=binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

async function saveGarden(uid, change) {
  // Compare-and-swap on the JSON revision keeps two simultaneous purchases
  // from replacing each other. Older gardens have no revision yet.
  for (let attempt = 0; attempt < 4; attempt++) {
    const { data, error } = await supabase.from('settings').select('garden_state').eq('user_id', uid).maybeSingle();
    if (error) throw error;
    const remote = data?.garden_state;
    const garden = mergeGarden(change.base, change.garden, remote);
    const payload = { garden_state: { ...garden, syncRevision: crypto.randomUUID() } };
    if (!data) {
      const insert = await supabase.from('settings').insert({ user_id: uid, tax_percent: 0, ...payload }).select('user_id');
      if (insert.error?.code === '23505') continue;
      if (insert.error) throw insert.error;
      if (insert.data?.length) return;
    } else {
      const update = supabase.from('settings').update(payload).eq('user_id', uid);
      const match = remote?.syncRevision
        ? update.eq('garden_state->>syncRevision', remote.syncRevision)
        : update.is('garden_state->>syncRevision', null);
      const saved = await match.select('user_id');
      if (saved.error) throw saved.error;
      if (saved.data?.length) return;
    }
  }
  throw new Error('Сад изменился во время сохранения');
}

async function saveFiles(uid, { added, removed }) {
  const storage = supabase.storage.from('homework-files');
  for (const { id, file } of added) {
    if (!file.path?.startsWith(uid + '/')) throw new Error('Проверьте путь вложения');
    const { data, error } = await supabase.from('homework_files').select('id')
      .eq('user_id', uid).eq('file_path', file.path).limit(1);
    if (error) throw error;
    if (data.length) continue;
    let size = file.size || 0;
    if (file.data) {
      const blob = dataUrlToBlob(file.data);
      const upload = await storage.upload(file.path, blob, {
        upsert: true, contentType: file.type || blob.type || 'application/octet-stream',
      });
      if (upload.error) throw upload.error;
      size = blob.size;
    }
    const result = await supabase.from('homework_files').insert({
      user_id: uid, homework_id: id, file_path: file.path, file_name: file.name,
      mime_type: file.type || null, file_size: size,
    });
    if (result.error) throw result.error;
  }
  const paths = removed.filter(path => path.startsWith(uid + '/'));
  if (paths.length) {
    const { error } = await storage.remove(paths);
    if (error) throw error;
    const result = await supabase.from('homework_files').delete().eq('user_id', uid).in('file_path', paths);
    if (result.error) throw result.error;
  }
}

const converters = { students: toDbStudent, lessons: toDbLesson, homework: toDbHomework, payments: toDbPayment };

export async function sendChange(uid, change) {
  if (change.lane === 'garden') return saveGarden(uid, change);
  if (change.lane === 'files') return saveFiles(uid, change);
  if (change.lane === 'tax') {
    const tax = Math.max(0, Math.min(100, Number(change.taxRate) || 0));
    const { error } = await supabase.from('settings').upsert({ user_id: uid, tax_percent: tax }, { onConflict: 'user_id' });
    if (error) throw error;
    return;
  }
  for (const [table, convert] of Object.entries(converters)) {
    const rows = change.rows[table] || [];
    const created = rows.filter(item => item.create).map(item => convert(item.row, uid));
    if (created.length) {
      const { error } = await supabase.from(table).upsert(created, { onConflict: 'id', ignoreDuplicates: true });
      if (error) throw error;
    }
    for (const { row, old, create } of rows) {
      if (create) continue;
      const previous = convert(old, uid);
      const patch = Object.fromEntries(Object.entries(convert(row, uid)).filter(([key, value]) => value !== previous[key]));
      if (!Object.keys(patch).length) continue;
      const { data, error } = await supabase.from(table).update(patch).eq('user_id', uid).eq('id', row.id).select('id');
      if (!error && !data?.length) throw new Error('Запись уже удалена на другом устройстве');
      if (error) throw error;
    }
  }
  for (const table of ['homework', 'payments', 'lessons', 'students']) {
    const ids = change.deleted[table] || [];
    for (let i = 0; i < ids.length; i += 50) {
      const { error } = await supabase.from(table).delete().eq('user_id', uid).in('id', ids.slice(i, i + 50));
      if (error) throw error;
    }
  }
}

async function readTable(table, uid) {
  const rows = [];
  for (;;) {
    let query = supabase.from(table).select('*').eq('user_id', uid);
    if (table !== 'settings') query = query.order('id').range(rows.length, rows.length + 999);
    const { data, error } = await query;
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error('Некорректный ответ облака');
    rows.push(...data);
    if (data.length < 1000) return { data: rows };
  }
}

export async function fetchCloudData(uid) {
  const tables = ['students', 'lessons', 'homework', 'payments', 'settings', 'homework_files'];
  const results = await Promise.all(tables.map(table => readTable(table, uid)));
  const garden = results[4].data[0]?.garden_state ?? null;
  const homeworkRows = results[2].data.map(fromDbHomework);
  const byId = new Map(homeworkRows.map(h => [h.id, h]));
  for (const f of results[5].data) {
    const h = byId.get(f.homework_id);
    if (!h || !f.file_path) continue;
    h.attachments.push({
      id: f.id, name: f.file_name || f.file_path.split('/').pop(),
      type: f.mime_type || '', path: f.file_path, size: Number(f.file_size || 0),
    });
  }

  const lessonRows = results[1].data.map(fromDbLesson).map(l => {
    const h = homeworkRows.find(x => String(x.lessonId || '') === String(l.id));
    return h ? { ...l, homework: h.text, homeworkDue: h.due, homeworkAttachments: h.attachments || [] } : l;
  });

  return {
    students: results[0].data.map(fromDbStudent),
    lessons: lessonRows,
    homework: homeworkRows,
    payments: results[3].data.map(fromDbPayment),
    taxRate: results[4].data[0]?.tax_percent ?? null,
    garden
  };
}
