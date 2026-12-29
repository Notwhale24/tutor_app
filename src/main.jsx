import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  CloudCheck, CloudOff, CloudUpload, CloudAlert, LoaderCircle, RefreshCw,
  BookOpen, CalendarDays, CheckCircle2, CircleDollarSign, Clock3,
  GraduationCap, LayoutDashboard, Menu, Plus, Search,
  Users, X, Trash2, ChevronLeft, ChevronRight, ClipboardList, Download, Upload, ArrowRightLeft
} from 'lucide-react';
import './styles.css';
import './cozy-theme.css';
import cozyFarmArt from './assets/cozy-farm-art.png';
import cozyStitchArt from './assets/cozy-stitch-art.png';
import CorgiPlayground from './CorgiPlayground';
import SuccessGarden from './SuccessGarden';
import CorgiFlowerVisit from './CorgiFlowerVisit';
import { initializeGarden, rewardLessons, buyDecoration, completesDay, updateStation } from './gardenProgress';
import useDailyMessages from './useDailyMessages';
import { supabase } from './supabaseClient';
import SchedulePage from './SchedulePage';
import { stationReady } from './stationProgress.js';
import './student-grades.css';

import { connectSync } from './cloudSync.js';
import { fetchCloudData, sendChange } from './cloudApi.js';

const today = new Date();
const localDateKey = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`; };
const localMonthKey = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
const isoToday = localDateKey(today);
const SUBJECTS = ['Математика', 'Русский язык', 'Физика'];
const RUB = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 });

const AccountContext = React.createContext(null);

const nav = [
  ['dashboard', 'Главная', LayoutDashboard],
  ['schedule', 'Расписание', CalendarDays],
  ['finance', 'Финансы', CircleDollarSign],
  ['students', 'Ученики', Users],
  ['homework', 'Домашние задания', ClipboardList],
];

const syncStates = {
  saved: { icon: CloudCheck, label: 'Всё в облаке' },
  saving: { icon: LoaderCircle, label: 'Сохраняю…' },
  pending: { icon: CloudUpload, label: 'Ждёт отправки' },
  files: { icon: CloudUpload, label: 'Вложения ждут отправки' },
  offline: { icon: CloudOff, label: 'Нет связи' },
  storage: { icon: CloudAlert, label: 'Ошибка сохранения' },
};

function SyncIndicator({ status, retry }) {
  const { icon: Icon, label } = syncStates[status];
  const canRetry = status !== 'saved' && status !== 'saving';
  return <div className="sync-indicator" data-state={status}>
    <span role="status" aria-atomic="true"><Icon size={15} aria-hidden="true"/>{label}</span>
    {canRetry && <button type="button" aria-label="Повторить синхронизацию" title="Повторить синхронизацию" onClick={retry}>
      <RefreshCw size={13} aria-hidden="true"/>
    </button>}
  </div>;
}

function LocalApp({ sync }) {
  const [students, setStudents] = useState(sync.initial.students);
  const [lessons, setLessons] = useState(sync.initial.lessons);
  const [homework, setHomework] = useState(sync.initial.homework);
  const [storedPayments, setStoredPayments] = useState(sync.initial.payments);
  const [taxRate, setTaxRate] = useState(sync.initial.taxRate);
  const [garden, setGarden] = useState(sync.initial.garden);
  const [syncStatus, setSyncStatus] = useState('saving');
  const [flowerVisit, setFlowerVisit] = useState(false);
  const [journeyOverlay, setJourneyOverlay] = useState(false);
  const onStationAction = useCallback(action => setGarden(previous => updateStation(previous, action)), []);
  const closeFlowerVisit = useCallback(() => setFlowerVisit(false), []);
  useEffect(() => { setGarden(prev => rewardLessons(prev, lessons, l => l.duration || getStudentDuration(students.find(s => String(s.id) === String(l.studentId)), l.subject) || 60)); }, [lessons, students]);
  const [page, setPage] = useState('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [studentModal, setStudentModal] = useState(false);
  const [lessonModal, setLessonModal] = useState(false);
  const [homeworkModal, setHomeworkModal] = useState(false);
  const [editHomework, setEditHomework] = useState(null);
  const [paymentModal, setPaymentModal] = useState(false);
  const [editLesson, setEditLesson] = useState(null);
  const [editStudent, setEditStudent] = useState(null);
  const [importInputKey, setImportInputKey] = useState(0);
  const [importConfirmData, setImportConfirmData] = useState(null);
  const [importMessage, setImportMessage] = useState('');

  useEffect(() => {
    const todayKey = localDateKey(new Date());
    setHomework(prev => {
      let changed = false;
      const next = prev.map(h => {
        if (h.due && h.due < todayKey && h.status !== 'done' && h.status !== 'not_done' && h.status !== 'archived') {
          changed = true;
          return { ...h, status: 'not_done' };
        }
        return h;
      });
      return changed ? next : prev;
    });
  }, []);

  const studentMap = useMemo(() => Object.fromEntries(students.map(s => [String(s.id), s])), [students]);
  const lessonMap = useMemo(() => new Map(lessons.map(lesson => [String(lesson.id), lesson])), [lessons]);
  const pricePayments = useCallback(records => records.map(payment => {
    if (payment.status !== 'unpaid' || !payment.lessonId || (payment.category && payment.category !== 'Урок')) return payment;
    const lesson = lessonMap.get(String(payment.lessonId));
    const student = lesson && studentMap[String(lesson.studentId)];
    if (!student) return payment;
    const amount = getStudentPrice(student, lesson.subject);
    return amount === payment.amount ? payment : { ...payment, amount };
  }), [lessonMap, studentMap]);
  const payments = useMemo(() => pricePayments(storedPayments), [pricePayments, storedPayments]);
  const setPayments = useCallback(update => {
    setStoredPayments(previous => typeof update === 'function' ? update(pricePayments(previous)) : update);
  }, [pricePayments, setStoredPayments]);
  const unpaid = payments.filter(p => p.status === 'unpaid').reduce((sum, p) => sum + Number(p.amount), 0);
  const monthIncome = payments.filter(p => p.status === 'paid' && p.category !== 'Налог').reduce((sum, p) => sum + Number(p.amount), 0);

  React.useLayoutEffect(() => sync.subscribe(data => {
    setStudents(data.students);
    setLessons(data.lessons);
    setHomework(data.homework);
    setStoredPayments(data.payments);
    setTaxRate(data.taxRate);
    setGarden(data.garden);
  }, setSyncStatus), [sync]);

  React.useLayoutEffect(() => {
    sync.capture({ students, lessons, homework, payments, garden, taxRate });
  }, [sync, students, lessons, homework, payments, garden, taxRate]);

  function addStudent(data) {
    setStudents(prev => [...prev, { ...data, id: crypto.randomUUID() }]);
    setStudentModal(false);
  }

  function updateStudent(id, patch) {
    setStudents(prev => prev.map(s => String(s.id) === String(id) ? { ...s, ...patch } : s));
    setEditStudent(null);
  }

  function addLesson(data) {
    const student=studentMap[String(data.studentId)]; if (!student) return {error:'Сначала добавьте ученика'};
    const duration=Number(data.duration||getStudentDuration(student,data.subject)||60); const idBase=crypto.randomUUID();
    const baseDate=new Date((data.date||isoToday)+'T00:00:00'); const repeatWeekly=!!data.repeatWeekly;
    if(repeatWeekly && !(data.repeatDays?.length)) return {error:'Выберите хотя бы один день недели'};
    const repeatUntil=repeatWeekly?new Date((data.repeatUntil||localDateKey(addMonths(baseDate,1)))+'T00:00:00'):baseDate;
    const days=repeatWeekly?(data.repeatDays?.length?data.repeatDays.map(Number):[baseDate.getDay()]):[baseDate.getDay()]; const occurrences=[];
    const checkConflict=(date,time,dur)=>lessons.some(l=>{
      const d=Number(l.duration||studentMap[String(l.studentId)]?.duration||60);
      return l.date===date&&l.status!=='cancelled'&&intervalsOverlap(toMinutes(time),toMinutes(time)+dur,toMinutes(l.time),toMinutes(l.time)+d);
    });
    if(!repeatWeekly){
      if(checkConflict(data.date,data.time,duration)) return {error:'Это время занято, выберите другое'};
      occurrences.push({...data,id:idBase,date:data.date,duration,repeatWeekly:undefined,repeatDays:undefined,repeatUntil:undefined,dayTimes:undefined,dayDurations:undefined,recurrenceId:null});
    } else {
      // Each selected weekday gets its own series, so Tuesday and Friday can be deleted independently.
      const seriesByDay=new Map(days.map(day=>[day,crypto.randomUUID()]));
      for(let cursor=new Date(baseDate);cursor<=repeatUntil;cursor=addDays(cursor,1)){
        const day=cursor.getDay(); if(!days.includes(day))continue;
        const date=localDateKey(cursor); const dayTime=(data.dayTimes&&data.dayTimes[String(day)])||data.time||'16:00';
        const dayDuration=Number(data.dayDurations?.[String(day)]||duration);
        if(checkConflict(date,dayTime,dayDuration)) return {error:'Это время занято, выберите другое'};
        occurrences.push({...data,id:crypto.randomUUID(),date,time:dayTime,duration:dayDuration,repeatWeekly:undefined,repeatDays:undefined,repeatUntil:undefined,dayTimes:undefined,dayDurations:undefined,recurrenceId:seriesByDay.get(day),topic:'',homework:'',comment:'',nextPlan:''});
      }
    }
    const newPayments=occurrences.map(l=>({id:crypto.randomUUID(),lessonId:l.id,studentId:l.studentId,subject:l.subject,amount:getStudentPrice(student,l.subject),date:l.date,status:'unpaid',category:'Урок'}));
    setLessons(prev=>[...prev,...occurrences]); setPayments(prev=>[...prev,...newPayments]); setLessonModal(false); return {ok:true};
  }

  function updateLesson(id, patch) {
    const day = localDateKey(new Date());
    const updated = lessons.map(l => String(l.id) === String(id) ? { ...l, ...patch } : l);
    if (patch.status === 'completed' && completesDay(lessons, updated, day, garden.celebrated)) {
      setGarden(prev => ({ ...prev, celebrated: [...new Set([...prev.celebrated, day])] }));
      setFlowerVisit(true);
    }
    setLessons(prev => prev.map(l => String(l.id) === String(id) ? { ...l, ...patch } : l));
    setPayments(prev => prev.map(p => {
      if (String(p.lessonId) !== String(id)) return p;
      const next = { ...p };
      const updatedStudentId = patch.studentId ?? next.studentId;
      next.studentId = updatedStudentId;
      next.subject = patch.subject ?? next.subject;
      next.date = patch.date ?? next.date;
      return next;
    }));
    if (Object.prototype.hasOwnProperty.call(patch, 'homework')) {
      const text = String(patch.homework || '').trim();
      const due = String(patch.homeworkDue || '').trim();
      const attachments = Array.isArray(patch.homeworkAttachments) ? patch.homeworkAttachments : [];
      setHomework(prev => {
        const linked = prev.find(h => h.lessonId === id);
        if (!text && !attachments.length) return linked ? prev.filter(h => String(h.id) !== String(linked.id)) : prev;
        const base = {
          studentId: patch.studentId ?? linked?.studentId ?? lessonStudentId(id),
          subject: patch.subject ?? linked?.subject ?? lessonSubject(id),
          text,
          due: due || linked?.due || '',
          attachments,
        };
        if (linked) return prev.map(h => String(h.id) === String(linked.id) ? { ...h, ...base, status: linked.status === 'done' ? 'done' : (base.due && base.due < localDateKey(new Date()) ? 'not_done' : (linked.status || 'pending')) } : h);
        return [...prev, { id: crypto.randomUUID(), lessonId: id, ...base, status: base.due && base.due < localDateKey(new Date()) ? 'not_done' : 'pending' }];
      });
    }
  }

  function deleteLesson(id, deleteFollowing=false) {
    const target = lessons.find(l => l.id === id);
    if (!target) return;
    const idsToDelete = deleteFollowing && target.recurrenceId
      ? lessons.filter(l => l.recurrenceId === target.recurrenceId && l.date >= target.date).map(l => l.id)
      : [id];
    setLessons(prev => prev.filter(l => !idsToDelete.includes(l.id)));
    setPayments(prev => prev.filter(p => !idsToDelete.includes(p.lessonId)));
    setHomework(prev => prev.filter(h => !idsToDelete.includes(h.lessonId)));
    setEditLesson(null);
  }

  function lessonStudentId(id) { return lessons.find(l => String(l.id) === String(id))?.studentId ?? null; }
  function lessonSubject(id) { return lessons.find(l => String(l.id) === String(id))?.subject ?? ''; }

  function addHomework(data) {
    const id = crypto.randomUUID();
    setHomework(prev => [...prev, { ...data, id, attachments: data.attachments || [] }]);
    if (data.lessonId) setLessons(prev => prev.map(l => String(l.id) === String(data.lessonId) ? { ...l, homework: data.text } : l));
    setHomeworkModal(false);
  }

  function updateHomework(id, patch) {
    const existing = homework.find(h => String(h.id) === String(id));
    const lessonId = existing?.lessonId || (String(id).startsWith('lesson-') ? String(id).slice(7) : null);
    const cleanPatch = patch || {};
    if (existing) {
      setHomework(prev => prev.map(h => String(h.id) === String(id) ? { ...h, ...cleanPatch } : h));
    } else if (lessonId) {
      const lesson = lessons.find(l => String(l.id) === String(lessonId));
      if (lesson) {
        setHomework(prev => [...prev, { id: crypto.randomUUID(), lessonId: lesson.id, studentId: cleanPatch.studentId ?? lesson.studentId, subject: cleanPatch.subject ?? lesson.subject, text: cleanPatch.text ?? lesson.homework ?? '', due: cleanPatch.due ?? lesson.homeworkDue ?? '', status: cleanPatch.status ?? 'pending', attachments: cleanPatch.attachments ?? lesson.homeworkAttachments ?? [] }]);
      }
    }
    if (lessonId) {
      setLessons(prev => prev.map(l => String(l.id) === String(lessonId) ? { ...l, homework: cleanPatch.text ?? l.homework, homeworkDue: cleanPatch.due ?? l.homeworkDue, homeworkAttachments: cleanPatch.attachments ?? l.homeworkAttachments } : l));
    }
    setEditHomework(null);
  }

  function deleteStudent(id) {
    setStudents(prev => prev.filter(s => String(s.id) !== String(id)));
    setLessons(prev => prev.filter(l => String(l.studentId) !== String(id)));
    setHomework(prev => prev.filter(h => String(h.studentId) !== String(id)));
    setPayments(prev => prev.filter(p => String(p.studentId) !== String(id)));
    setSelectedStudent(null);
  }

  function exportBackup() {
    const payload = {
      app: 'Tutor Manager',
      version: '2.1.1',
      exportedAt: new Date().toISOString(),
      students,
      lessons,
      homework,
      payments,
      garden
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tutor-manager-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportByType(type) {
    const payloadMap = {
      students: { type: 'Ученики', exportedAt: new Date().toISOString(), students },
      homework: { type: 'Домашние задания', exportedAt: new Date().toISOString(), homework },
      finance: { type: 'Финансы', exportedAt: new Date().toISOString(), payments },
      all: { app: 'Tutor Manager', version: '2.1.0', exportedAt: new Date().toISOString(), students, lessons, homework, payments, garden }
    };
    const payload = payloadMap[type] || payloadMap.all;
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const suffix = type === 'all' ? 'backup' : type;
    a.download = `tutor-manager-${suffix}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function importBackup(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        if (!Array.isArray(data.students) || !Array.isArray(data.lessons) || !Array.isArray(data.homework) || !Array.isArray(data.payments)) throw new Error('Некорректный файл резервной копии');
        setImportConfirmData(data);
      } catch {
        setImportMessage('Не удалось восстановить данные из файла. Проверьте резервную копию.');
      } finally {
        setImportInputKey(x => x + 1);
      }
    };
    reader.readAsText(file, 'utf-8');
  }

  function confirmImport() {
    if (!importConfirmData) return;
    const data=importConfirmData;
    setStudents(data.students); setLessons(data.lessons); setHomework(data.homework); setPayments(data.payments);
    if (data.garden) setGarden(initializeGarden(data.garden, data.lessons));
    setSelectedStudent(null); setPage('dashboard'); setImportConfirmData(null); setImportMessage('Данные успешно восстановлены.');
  }

  const go = (p) => { setPage(p); setSidebarOpen(false); };

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-icon"><CozyArt scene="logo" /></div>
          <div><b>Tutor Manager</b><span>Уютный кабинет</span></div>
        </div>
        <nav>{nav.map(([id, label, Icon]) => (
          <button key={id} className={page === id ? 'active' : ''} onClick={() => go(id)}>
            <Icon size={19} /><span>{label}</span>
          </button>
        ))}</nav>
        <div className="sidebar-garden"><CozyArt scene="corgi" /></div>
        <div className="sidebar-footer"><div>С заботой о каждом занятии</div><div className="backup-tools"><button type="button" className="backup-btn" onClick={exportBackup}><Download size={14} /> Экспорт</button><select className="backup-select" defaultValue="all" onChange={e=>exportByType(e.target.value)}><option value="all">Экспортировать…</option><option value="students">Только ученики</option><option value="homework">Только ДЗ</option><option value="finance">Только финансы</option></select><label className="backup-btn"><Upload size={14} /> Импорт<input key={importInputKey} type="file" accept="application/json,.json" onChange={importBackup} /></label><button type="button" className="backup-btn" onClick={() => supabase.auth.signOut({ scope: 'local' })}>Выйти</button></div></div>
      </aside>

      {sidebarOpen && <div className="backdrop" onClick={() => setSidebarOpen(false)} />}
      <CorgiPlayground paused={Boolean(flowerVisit || journeyOverlay || sidebarOpen || studentModal || editStudent || lessonModal || editLesson || homeworkModal || editHomework || paymentModal || importConfirmData)} />
      {flowerVisit && <CorgiFlowerVisit onClose={closeFlowerVisit} />}

      <main className="main">
        <header className="topbar">
          <button className="icon-button mobile-menu" aria-label="Открыть меню" onClick={() => setSidebarOpen(true)}><Menu size={22} /></button>
          <div>
            <h1>{page === 'dashboard' ? 'Хорошего дня! ☀️' : nav.find(x => x[0] === page)?.[1] || 'Главная'}</h1>
            <div className="topbar-meta">
              <span className="date">{new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
              <SyncIndicator status={syncStatus} retry={sync.retry}/>
            </div>
          </div>
          {page === 'dashboard' && <button className="primary top-add-lesson" aria-label="Добавить занятие" onClick={() => setLessonModal(true)}><Plus size={18}/><span>Добавить занятие</span></button>}
        </header>

        <div className="content">
          {syncStatus === 'storage' && <div className="sync-notice" role="alert">Не удалось сохранить локальную копию. Дождитесь синхронизации перед обновлением страницы.</div>}
          {page === 'dashboard' && <Dashboard
            students={students}
            lessons={lessons}
            homework={homework}
            payments={payments}
            studentMap={studentMap}
            garden={garden}
            onStationAction={onStationAction}
            onJourneyOverlayChange={setJourneyOverlay}
            onGardenBuy={id => setGarden(prev => buyDecoration(prev, id))}
            onGardenToggle={id => setGarden(prev => prev.owned.includes(id) ? { ...prev, hidden: prev.hidden.includes(id) ? prev.hidden.filter(x => x !== id) : [...prev.hidden, id] } : prev)}
            onLessonUpdate={updateLesson}
            onAddLesson={date => setLessonModal(date)}
            onHomework={() => setHomeworkModal(true)}
            onStudent={(id) => { setSelectedStudent(id); setPage('students'); }}
          />}
          {page === 'students' && <StudentsPage
            students={students}
            lessons={lessons}
            homework={homework}
            payments={payments}
            studentMap={studentMap}
            selectedStudent={selectedStudent}
            setSelectedStudent={setSelectedStudent}
            onAdd={() => setStudentModal(true)}
            onDelete={deleteStudent}
            onEditStudent={setEditStudent}
          />}
          {page === 'schedule' && <SchedulePage
            students={students}
            lessons={lessons}
            studentMap={studentMap}
            onAdd={() => setLessonModal(true)}
            onUpdate={updateLesson}
            onEdit={setEditLesson}
          />}
          {page === 'homework' && <HomeworkPage
            homework={homework}
            setHomework={setHomework}
            students={students}
            lessons={lessons}
            setLessons={setLessons}
            onAdd={() => setHomeworkModal(true)}
            onEdit={setEditHomework}
          />}
          {page === 'finance' && <FinancePage
            payments={payments}
            setPayments={setPayments}
            students={students}
            lessons={lessons}
            monthIncome={monthIncome}
            unpaid={unpaid}
            onAdd={() => setPaymentModal(true)}
            taxRate={taxRate} setTaxRate={setTaxRate}
          />}
        </div>
      </main>

      {studentModal && <StudentModal onClose={() => setStudentModal(false)} onSave={addStudent} />}
      {editStudent && <StudentModal initial={editStudent} title="Редактировать ученика" onClose={() => setEditStudent(null)} onSave={(patch) => updateStudent(editStudent.id, patch)} isEdit />}
      {lessonModal && <LessonModal students={students} initialDate={typeof lessonModal === 'string' ? lessonModal : undefined} onClose={() => setLessonModal(false)} onSave={addLesson} />}
      {importConfirmData&&<div className="delete-confirm global-confirm"><strong>Восстановить данные из файла?</strong><span>Текущие данные в приложении будут заменены данными из резервной копии.</span><div className="modal-actions"><button type="button" className="ghost" onClick={()=>setImportConfirmData(null)}>Отмена</button><button type="button" className="primary" onClick={confirmImport}>Восстановить</button></div></div>}
      {importMessage&&<div className="inline-message"><span>{importMessage}</span><button type="button" onClick={()=>setImportMessage('')}><X size={15}/></button></div>}
      {editLesson && <LessonEditModal lesson={editLesson} students={students} lessons={lessons} onClose={() => setEditLesson(null)} onSave={(patch) => { updateLesson(editLesson.id, patch); setEditLesson(null); }} onDelete={deleteLesson} />}
      {homeworkModal && <HomeworkModal students={students} onClose={() => setHomeworkModal(false)} onSave={addHomework} />}
      {editHomework && <HomeworkModal students={students} initial={editHomework} title="Редактировать домашнее задание" isEdit onClose={() => setEditHomework(null)} onSave={(patch) => updateHomework(editHomework.id, patch)} />}
      {paymentModal && <PaymentModal students={students} onClose={() => setPaymentModal(false)} onSave={(data) => { setPayments(prev => [...prev, { ...data, id: crypto.randomUUID() }]); setPaymentModal(false); }} />}
    </div>
  );
}

function CozyArt({ scene, className = '' }) {
  if (scene === 'farm') return <svg className={`cozy-art cozy-art-farm ${className}`} viewBox="810 78 770 200" aria-hidden="true" focusable="false"><defs><clipPath id="cozy-stitch-banner"><rect x="810" y="78" width="770" height="200" /></clipPath></defs><image href={cozyStitchArt} width="1586" height="992" clipPath="url(#cozy-stitch-banner)" /></svg>;
  const crops = {
    logo: '25 29 70 70',
    farm: '815 94 748 230',
    corgi: '0 490 282 425',
    krosh: '1432 426 125 94',
    minion: '1438 685 120 115',
  };
  return <svg className={`cozy-art cozy-art-${scene} ${className}`} viewBox={crops[scene]} aria-hidden="true" focusable="false"><image href={cozyFarmArt} width="1586" height="992" /></svg>;
}

function Stat({ icon: Icon, label, value, hint }) {
  return <div className="stat card"><div className="stat-icon"><Icon size={20} /></div><div><span>{label}</span><strong>{value}</strong><small>{hint}</small></div></div>;
}

function Dashboard({ students, lessons, homework, payments, studentMap, onLessonUpdate, onAddLesson, onHomework, onStudent, garden, onGardenBuy, onGardenToggle, onStationAction, onJourneyOverlayChange }) {
  const dailyMessages = useDailyMessages();
  const currentDate = new Date();
  const days = [
    { title: 'Сегодня', date: localDateKey(currentDate), empty: 'На сегодня уроков нет' },
    { title: 'Завтра', date: localDateKey(addDays(currentDate, 1)), empty: 'На завтра уроков нет' },
  ];
  const pending = homework.filter(h => h.status !== 'done' && h.status !== 'archived');
  const weekStart = startOfWeek(new Date());
  const weekEnd = addDays(weekStart, 7);
  const weekUnpaid = payments.filter(p => { const d = new Date(p.date + 'T00:00:00'); return p.status === 'unpaid' && d >= weekStart && d < weekEnd; }).reduce((sum, p) => sum + Number(p.amount), 0);

  return <div className="page-grid dashboard">
    <section className="welcome-garden" aria-label="Добро пожаловать в уютный кабинет">
      <div className="welcome-copy"><span className="welcome-eyebrow">ВАШ МАЛЕНЬКИЙ МИР БОЛЬШИХ УСПЕХОВ</span><h2>{dailyMessages.bannerTitle}</h2><p>{dailyMessages.bannerSubtitle}</p><span className="welcome-sprout" aria-hidden="true">❧</span></div>
      <CozyArt scene="farm" />
    </section>
    <div className="stats-grid">
      <Stat icon={Users} label="Активные ученики" value={students.length} hint="в базе сейчас" />
      <Stat icon={CalendarDays} label="Уроков проведено" value={lessons.filter(l => l.status === 'completed').length} hint="за всё время" />
      <Stat icon={ClipboardList} label="Домашек ждут" value={pending.length} hint="нужно проверить" />
      <Stat icon={CircleDollarSign} label="Не оплачено" value={formatMoney(weekUnpaid)} hint="за текущую неделю" />
      <Stat icon={CircleDollarSign} label="Доход за всё время" value={formatMoney(payments.filter(p => p.status === 'paid' && p.category !== 'Налог').reduce((sum, p) => sum + Number(p.amount), 0))} hint="по отмеченным оплатам" />
    </div>
    <div className="dashboard-sections">
      <div className="dashboard-days">
        {days.map(day => {
          const dayLessons = lessons.filter(l => l.date === day.date).sort((a, b) => a.time.localeCompare(b.time));
          const count = dayLessons.length;
          const noun = count % 10 === 1 && count % 100 !== 11 ? 'занятие' : count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14) ? 'занятия' : 'занятий';
          return <section key={day.date} className="card section-card day-card" aria-label={`Занятия: ${day.title.toLowerCase()}`}>
            <div className="section-head"><div><h2>{day.title}</h2><span>{count} {noun}</span></div><button className="ghost" aria-label={`Добавить занятие ${day.title.toLowerCase()}`} onClick={() => onAddLesson(day.date)}><Plus size={16} /> Добавить</button></div>
            <div className="lesson-list">{dayLessons.map(l => <LessonRow key={l.id} lesson={l} student={studentMap[String(l.studentId)]} onStudent={onStudent} onUpdate={onLessonUpdate} />)}{!count && <Empty text={day.empty} />}</div>
          </section>;
        })}
      </div>
      <SuccessGarden garden={garden} onBuy={onGardenBuy} onToggle={onGardenToggle}
        onStationAction={onStationAction} onJourneyOverlayChange={onJourneyOverlayChange} startInVillage={stationReady(garden.station)}/>
      <div className="dashboard-side">
      <section className="card section-card garden-homework">
        <CozyArt scene="krosh" />
        <div className="section-head"><div><h2>Домашние задания</h2><span>что нужно проверить</span></div><button className="ghost" onClick={onHomework}><Plus size={16} /> Добавить</button></div>
        {pending.slice(0, 5).map(h => <div className="homework-mini" key={h.id}><div className="checkbox-dot" /><div><b>{studentMap[String(h.studentId)]?.name}</b><span>{h.subject} • {h.text || 'Задание во вложении'}</span></div><small>{h.due ? `до ${formatDate(h.due)}` : 'без срока'}</small></div>)}{!pending.length && <Empty text="Все домашки выполнены 🎉" />}
      </section>
      <aside className="garden-note"><div><span>{dailyMessages.noteLabel}</span><strong>{dailyMessages.noteTitle}</strong><span className="note-heart" aria-hidden="true">♡</span></div><CozyArt scene="minion" /></aside>
      </div>
    </div>
  </div>;
}

function LessonRow({ lesson, student, onStudent, onUpdate }) {
  return <div className="lesson-row">
    <div className="lesson-time">{lesson.time} – {formatEndTime(lesson.time, lesson.duration || student?.duration || 60)}<small>{lesson.duration || student?.duration || 60} мин</small></div>
    <button className="lesson-person" onClick={() => onStudent(student?.id)}><div className="avatar">{initials(student?.name)}</div><div><b>{student?.name || 'Удалённый ученик'}</b><span>{lesson.subject || student?.subject}</span></div></button>
    <div className="lesson-topic">{lesson.topic || <span className="muted">Тема не указана</span>}</div>
    <select value={lesson.status} onChange={e => onUpdate(lesson.id, { status: e.target.value })} className={`status status-${lesson.status}`}>
      <option value="planned">Запланирован</option><option value="completed">Проведён</option>
      {lesson.status === 'cancelled' && <option value="cancelled" disabled>Ранее отменён</option>}
    </select>
  </div>;
}

function StudentsPage({ students, lessons, homework, payments, studentMap, selectedStudent, setSelectedStudent, onAdd, onDelete, onEditStudent }) {
  const [q, setQ] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const filtered = students.filter(s => `${s.name} ${s.subject} ${s.secondSubject || ''}`.toLowerCase().includes(q.toLowerCase()));
  const s = students.find(x => String(x.id) === String(selectedStudent));

  if (s) {
    const ls = lessons.filter(l => String(l.studentId) === String(s.id)).sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
    const hs = homework.filter(h => String(h.studentId) === String(s.id));
    const paid = payments.filter(p => String(p.studentId) === String(s.id) && p.status === 'paid').reduce((sum, p) => sum + Number(p.amount), 0);
    const debt = payments.filter(p => String(p.studentId) === String(s.id) && p.status === 'unpaid').reduce((sum, p) => sum + Number(p.amount), 0);

    return <div className="page-grid">
      <button className="back-link" onClick={() => setSelectedStudent(null)}><ChevronLeft size={17} /> Все ученики</button>
      <section className="card student-hero">
        <div className="avatar big">{initials(s.name)}</div>
        <div className="student-main"><h2>{s.name}</h2><div className="pills"><span>{s.subject}</span>{s.secondSubject && <span>{s.secondSubject}</span>}<span>{s.grade} класс</span><span>{formatMoney(s.price)} / {s.subject}</span>{s.secondSubject&&<span>{formatMoney(s.priceSecond||0)} / {s.secondSubject}</span>}<span>{s.duration} мин</span></div>{s.notes && <p>{s.notes}</p>}</div>
        <div className="student-actions"><button className="ghost" onClick={() => onEditStudent(s)}><GraduationCap size={16} /> Редактировать</button><button className="danger" onClick={() => setDeleteOpen(true)}><Trash2 size={16} /> Удалить</button></div>{deleteOpen&&<div className="delete-confirm"><strong>Удалить ученика?</strong><span>Все связанные занятия, ДЗ и финансовые записи тоже будут удалены.</span><div className="modal-actions"><button type="button" className="ghost" onClick={()=>setDeleteOpen(false)}>Отмена</button><button type="button" className="danger" onClick={()=>{setDeleteOpen(false);onDelete(s.id);}}><Trash2 size={16}/> Подтвердить удаление</button></div></div>}
      </section>
      <div className="two-col">
        <section className="card section-card"><div className="section-head"><div><h2>История занятий</h2><span>{ls.length} записей</span></div></div>{ls.map(l => <div className="history-row" key={l.id}><div className="history-date"><b>{formatDate(l.date)}</b><small>{l.time} • {l.duration || s.duration || 60} мин</small></div><div><b>{l.topic || 'Без темы'}</b><small>{l.homework ? `Д/з: ${l.homework}` : 'Без домашнего задания'}</small></div><Badge status={l.status} /></div>)}{!ls.length && <Empty text="Занятий пока нет" />}</section>
        <section className="card section-card"><div className="section-head"><div><h2>Сводка</h2><span>по ученику</span></div></div><div className="detail-list"><div><span>Выполнено домашних заданий</span><b>{hs.filter(h => h.status === 'done').length} / {hs.length}</b></div><div><span>Получено</span><b>{formatMoney(paid)}</b></div><div><span>Долг</span><b className={debt ? 'danger-text' : ''}>{formatMoney(debt)}</b></div><div><span>Номер ученика</span><b>{s.phone || '—'}</b></div><div><span>Номер родителя</span><b>{s.parentPhone || '—'}</b></div><div><span>Ссылка на Яндекс Телемост</span>{s.telemostLink ? <a className="telemost-link" href={s.telemostLink} target="_blank" rel="noreferrer">{s.telemostLink}</a> : <b>—</b>}</div><div><span>Ссылка на Яндекс Доску</span>{s.yandexBoardLink ? <a className="telemost-link" href={s.yandexBoardLink} target="_blank" rel="noreferrer">{s.yandexBoardLink}</a> : <b>—</b>}</div></div></section>
      </div>
    </div>;
  }

  const byGrade = new Map();
  for (const student of filtered) {
    const grade = String(student.grade ?? '').trim();
    if (!byGrade.has(grade)) byGrade.set(grade, []);
    byGrade.get(grade).push(student);
  }
  const grades = [...byGrade].sort(([a], [b]) => {
    if (!a || !b) return Number(!a) - Number(!b);
    return a.localeCompare(b, 'ru', { numeric: true });
  });

  return <div className="page-grid">
    <div className="toolbar"><div className="search"><Search size={18} /><input placeholder="Поиск ученика..." value={q} onChange={e => setQ(e.target.value)} /></div><button className="primary" onClick={onAdd}><Plus size={18} /> Добавить ученика</button></div>
    <section className="card table-card student-grades" aria-label="Ученики по классам">
      {filtered.length ? <table>
        <thead><tr>{grades.map(([grade]) => <th key={grade} scope="col">{grade ? (/^\d+$/.test(grade) ? `${grade} класс` : grade) : 'Без класса'}</th>)}</tr></thead>
        <tbody><tr>{grades.map(([grade, group]) => <td key={grade}><div className="student-grade-column">{group.map(student => (
          <button type="button" className="student-grade-entry" key={student.id} onClick={() => setSelectedStudent(student.id)}>
            <span className="avatar" aria-hidden="true">{initials(student.name)}</span>
            <span className="student-grade-details">
              <b>{student.name}</b>
              <span className="student-grade-prices">
                <span>{formatMoney(student.price)}{student.subject && <small>{student.subject}</small>}</span>
                {student.secondSubject && <span>{formatMoney(student.priceSecond)}<small>{student.secondSubject}</small></span>}
              </span>
            </span>
          </button>
        ))}</div></td>)}</tr></tbody>
      </table> : <Empty text="Ничего не найдено" />}
    </section>
  </div>;
}

function HomeworkPage({ homework, setHomework, students, lessons, setLessons, onAdd, onEdit }) {
  const map=Object.fromEntries(students.map(s=>[String(s.id),s]));
  const [attachmentViewer, setAttachmentViewer] = useState(null);
  const linkedFromLessons=lessons.filter(l=>String(l.homework||'').trim() || (Array.isArray(l.homeworkAttachments) && l.homeworkAttachments.length>0)).map(l=>({
    id:`lesson-${l.id}`, lessonId:l.id, studentId:l.studentId, subject:l.subject, text:l.homework || '',
    due:l.homeworkDue||'', status:l.homeworkDue && l.homeworkDue < localDateKey(new Date()) ? 'not_done' : 'pending',
    attachments:l.homeworkAttachments||[]
  }));
  const rows=[...homework];
  linkedFromLessons.forEach(h=>{ if(!rows.some(x=>String(x.lessonId||'')===String(h.lessonId))) rows.push(h); });
  const [tab,setTab]=useState('current');
  const [studentFilter,setStudentFilter]=useState('all');
  const [subjectFilter,setSubjectFilter]=useState('all');
  const [deleteTarget,setDeleteTarget]=useState(null);
  const filteredRows=rows.filter(h=>{
    const byStudent=studentFilter==='all'||String(h.studentId)===String(studentFilter);
    const bySubject=subjectFilter==='all'||h.subject===subjectFilter;
    return byStudent&&bySubject;
  });
  const archived=filteredRows.filter(h=>h.status==='archived');
  const current=filteredRows.filter(h=>h.status!=='archived');
  const visible=tab==='current'?current:archived;

  function nextStatus(status){
    return status==='pending'?'not_done':status==='not_done'?'done':'pending';
  }

  function toggle(h){
    const next=nextStatus(h.status);
    const real=homework.find(x=>String(x.id)===String(h.id));
    if(real){
      setHomework(prev=>prev.map(x=>String(x.id)===String(h.id)?{...x,status:next}:x));
      return;
    }
    // Legacy/synthetic lesson homework: materialize it as a normal homework row so the status persists in the cloud.
    if(h.lessonId){
      setHomework(prev=>[...prev,{ id:crypto.randomUUID(), lessonId:h.lessonId, studentId:h.studentId, subject:h.subject, text:h.text, due:h.due||'', status:next, attachments:h.attachments||[] }]);
    }
  }

  function archiveDone(){
    setHomework(prev=>prev.map(h=>h.status==='done'?{...h,status:'archived'}:h));
  }

  function requestDelete(h){ setDeleteTarget(h); }

  function confirmDelete(){
    const h=deleteTarget;
    if(!h) return;
    setHomework(prev=>prev.filter(x=>String(x.id)!==String(h.id)));
    if(h.lessonId){
      setLessons(prev=>prev.map(l=>String(l.id)===String(h.lessonId)?{...l,homework:'',homeworkDue:'',homeworkAttachments:[]}:l));
    }
    setDeleteTarget(null);
  }

  const statusText=h=>h.status==='done'?'Выполнено':h.status==='not_done'?'Не выполнено':h.status==='archived'?'В архиве':'Ожидает';
  const subjects=[...new Set(rows.map(h=>h.subject).filter(Boolean))];
  return <div className="page-grid">
    <section className="card section-card homework-action-card"><div className="section-head"><div><h2>Добавить домашнее задание</h2><span>можно добавить отдельно от урока</span></div><button className="primary" onClick={onAdd} disabled={!students.length}><Plus size={18}/> Добавить домашнее задание</button></div></section>
    <div className="stats-grid compact"><Stat icon={ClipboardList} label="Всего заданий" value={rows.length} hint="в базе"/><Stat icon={CheckCircle2} label="Выполнено" value={rows.filter(h=>h.status==='done').length} hint="закрытых задач"/><Stat icon={Clock3} label="Ожидают" value={rows.filter(h=>h.status==='pending').length} hint="нужно проверить"/></div>
    <section className="card section-card"><div className="section-head homework-list-head"><div><h2>Домашние задания</h2><span>{tab==='current'?'актуальные задания':'архив заданий'}</span></div><div className="homework-tools"><div className="segmented"><button className={tab==='current'?'active':''} onClick={()=>setTab('current')}>Текущие</button><button className={tab==='archive'?'active':''} onClick={()=>setTab('archive')}>Архив</button></div><button className="ghost" onClick={archiveDone} disabled={!rows.some(h=>h.status==='done')}>Архивировать выполненные</button></div></div>
      <div className="filters-row"><select value={studentFilter} onChange={e=>setStudentFilter(e.target.value)}><option value="all">Все ученики</option>{students.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select><select value={subjectFilter} onChange={e=>setSubjectFilter(e.target.value)}><option value="all">Все предметы</option>{subjects.map(s=><option key={s}>{s}</option>)}</select></div>
      {visible.map(h=><div className={`hw-row ${h.status==='done'||h.status==='archived'?'done':''}`} key={h.id}>
        <div onClick={()=>toggle(h)}><b>{map[String(h.studentId)]?.name||'Удалённый ученик'}</b><span>{h.subject} • {h.text || 'Задание во вложении'}</span>{(h.attachments?.length>0)&&<div className="hw-attachments-mini">{h.attachments.slice(0,3).map((a,i)=>a.type?.startsWith('image/')?<button type="button" className="attachment-thumb" key={i} onClick={e=>{e.stopPropagation();setAttachmentViewer(a);}}><AttachmentThumbnail attachment={a} /></button>:<button type="button" className="file-chip file-chip-button" key={i} onClick={e=>{e.stopPropagation();setAttachmentViewer(a);}}>{a.name}</button>)}</div>}</div>
        <small onClick={()=>toggle(h)} className={h.due && h.due < localDateKey(new Date()) && h.status!=='done' ? 'overdue' : ''}>{h.due?`до ${formatDate(h.due)}`:'без срока'}</small>
        <span onClick={()=>toggle(h)} className={`hw-status ${h.status==='done'||h.status==='archived'?'success-text':h.status==='not_done'?'danger-text':'pending-text'}`}>{statusText(h)}</span>
        <div className="hw-quick-actions"><button type="button" className="icon-action" title="Редактировать" onClick={()=>onEdit(h)}>✎</button><button type="button" className="icon-action danger-icon" title="Удалить" onClick={()=>requestDelete(h)}><Trash2 size={15}/></button></div>
      </div>)}
      {!visible.length&&<Empty text={tab==='current'?'Нет заданий по выбранным фильтрам':'Архив пуст'}/>}</section>
      {deleteTarget&&<div className="delete-confirm homework-delete-confirm"><strong>Удалить домашнее задание?</strong><span>Действие нельзя отменить.</span><div className="modal-actions"><button type="button" className="ghost" onClick={()=>setDeleteTarget(null)}>Отмена</button><button type="button" className="danger" onClick={confirmDelete}><Trash2 size={16}/> Подтвердить удаление</button></div></div>}
      {attachmentViewer&&<AttachmentViewer attachment={attachmentViewer} onClose={()=>setAttachmentViewer(null)} />}
  </div>;
}
function FinancePage({ payments, setPayments, students, lessons, onAdd, taxRate, setTaxRate }) {
  const map = Object.fromEntries(students.map(s => [String(s.id), s]));
  const [selectedWeek, setSelectedWeek] = useState(() => localDateKey(startOfWeek(new Date())));
  const [periodOpen, setPeriodOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [from, setFrom] = useState(isoToday);
  const [to, setTo] = useState(isoToday);
  const weekStart = new Date(selectedWeek + 'T00:00:00');
  const weekEnd = addDays(weekStart, 7);
  const currentWeek = localDateKey(startOfWeek(new Date()));
  const weekDateFormat = { day: 'numeric', month: 'long', year: 'numeric' };
  const weekLabel = `${weekStart.toLocaleDateString('ru-RU', weekDateFormat)} — ${addDays(weekStart, 6).toLocaleDateString('ru-RU', weekDateFormat)}`;
  const changeWeek = (offset) => {
    setSelectedWeek(localDateKey(addDays(weekStart, offset * 7)));
    setDeleteTarget(null);
  };
  const weekPayments = payments
    .filter(p => {
      const d = new Date(p.date + 'T00:00:00');
      return d >= weekStart && d < weekEnd && p.category !== 'Налог';
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  const weekLessonPayments = weekPayments.filter(p => p.category !== 'Другое');
  const weekGross = weekLessonPayments.filter(p => p.status === 'paid').reduce((s, p) => s + Number(p.amount), 0);
  const weekUnpaid = weekLessonPayments.filter(p => p.status === 'unpaid').reduce((s, p) => s + Number(p.amount), 0);
  const weekRemaining = lessons.filter(l => {
    const d = new Date(l.date + 'T00:00:00');
    return d >= weekStart && d < weekEnd && l.status === 'planned';
  }).length;

  const currentMonth = isoToday.slice(0, 7);
  const monthGross = payments
    .filter(p => String(p.date).startsWith(currentMonth) && p.category !== 'Налог' && p.category !== 'Другое' && p.status === 'paid')
    .reduce((s, p) => s + Number(p.amount), 0);

  const rate = Math.max(0, Math.min(100, Number(taxRate) || 0));
  const weekTax = weekGross * rate / 100;
  const monthTax = monthGross * rate / 100;
  const weekNet = weekGross - weekTax;
  const monthNet = monthGross - monthTax;

  const periodLessons = lessons.filter(l => l.date >= from && l.date <= to && l.status !== 'cancelled');
  const periodTotal = periodLessons.reduce((s, l) => s + getStudentPrice(map[l.studentId], l.subject), 0);

  const toggle = id => setPayments(prev => prev.map(p => String(p.id) === String(id) ? { ...p, status: p.status === 'paid' ? 'unpaid' : 'paid' } : p));
  const requestDelete = (payment) => setDeleteTarget(payment);
  const confirmDelete = () => {
    if (!deleteTarget) return;
    setPayments(prev => prev.filter(p => String(p.id) !== String(deleteTarget.id)));
    setDeleteTarget(null);
  };

  return <div className="page-grid">
    <section className="card section-card finance-action-card">
      <div className="section-head">
        <div><h2>Добавить оплату</h2><span>можно добавить финансовую запись вручную</span></div>
        <button className="primary" onClick={onAdd} disabled={!students.length}><Plus size={18}/> Добавить оплату</button>
      </div>
    </section>

    <section className="card section-card finance-week-picker" aria-label="Выбор недели для финансов">
      <div className="finance-week-title"><h2>Финансы за неделю</h2><span aria-live="polite">{weekLabel}</span></div>
      <div className="finance-week-controls">
        <button type="button" className="ghost" aria-label="Предыдущая неделя" title="Предыдущая неделя" onClick={() => changeWeek(-1)}><ChevronLeft size={18}/></button>
        <button type="button" className="ghost" disabled={selectedWeek === currentWeek} onClick={() => { setSelectedWeek(currentWeek); setDeleteTarget(null); }}>Текущая неделя</button>
        <button type="button" className="ghost" aria-label="Следующая неделя" title="Следующая неделя" onClick={() => changeWeek(1)}><ChevronRight size={18}/></button>
      </div>
    </section>

    <div className="stats-grid finance-stats">
      <Stat icon={CircleDollarSign} label="Доход за неделю" value={formatMoney(weekNet)} hint={`после налога ${rate}%`} />
      <Stat icon={Clock3} label="Не оплачено" value={formatMoney(weekUnpaid)} hint="за выбранную неделю" />
      <Stat icon={CalendarDays} label="Занятий запланировано" value={weekRemaining} hint="на неделю" />
      <Stat icon={CircleDollarSign} label="Доход за месяц" value={formatMoney(monthNet)} hint={`после налога ${rate}%`} />
    </div>

    <section className="card section-card tax-card">
      <div className="section-head">
        <div><h2>Налог</h2><span>укажите процент, который нужно вычесть из дохода</span></div>
        <div className="tax-settings">
          <label className="tax-rate-label">Ставка налога, % <input className="tax-input" type="number" min="0" max="100" step="0.1" value={taxRate} onChange={e => setTaxRate(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && String(taxRate).trim() === '') { e.preventDefault(); setTaxRate('0'); } }}/></label>
          <div className="tax-calculated">За месяц: <b>{formatMoney(monthTax)}</b></div>
        </div>
      </div>
    </section>

    <section className="card section-card period-card">
      <div className="section-head"><div><h2>Расчёт за период</h2><span>сумма занятий за выбранные даты</span></div><button className="ghost" onClick={()=>setPeriodOpen(v=>!v)}><CalendarDays size={16}/> {periodOpen?'Скрыть расчёт':'Рассчитать за период'}</button></div>
      {periodOpen&&<div className="period-panel"><label>С <input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>По <input type="date" value={to} min={from} onChange={e=>setTo(e.target.value)}/></label><div className="period-result"><span>{periodLessons.length} занятий за выбранный период</span><strong>{formatMoney(periodTotal)}</strong></div></div>}
    </section>

    <section className="card table-card">
      <div className="table-head finance-head"><span>Ученик</span><span>Дата</span><span>Сумма</span><span>Статус</span><span></span></div>
      {weekPayments.map(p=><div className="table-row finance-row" key={p.id} onClick={()=>toggle(p.id)}>
        <div className="user-cell"><div className="avatar">{initials(map[String(p.studentId)]?.name)}</div><b>{map[String(p.studentId)]?.name||'Удалённый ученик'}</b></div>
        <span>{formatDate(p.date)}</span>
        <span>{formatMoney(p.amount)}</span>
        <span className={p.status==='paid'?'success-text':'danger-text'}>{p.status==='paid'?'Оплачено':'Не оплачено'}</span>
        <button type="button" className="icon-action danger-icon finance-delete-btn" title="Удалить оплату" onClick={e=>{e.stopPropagation();requestDelete(p);}}><Trash2 size={15}/></button>
      </div>)}
      {!weekPayments.length&&<Empty text="В выбранной неделе финансовых записей пока нет"/>}
      {deleteTarget&&<div className="delete-confirm finance-delete-confirm">
        <strong>Удалить финансовую запись?</strong>
        <span>Запись на {formatDate(deleteTarget.date)} на сумму {formatMoney(deleteTarget.amount)} будет удалена.</span>
        <div className="modal-actions">
          <button type="button" className="ghost" onClick={()=>setDeleteTarget(null)}>Отмена</button>
          <button type="button" className="danger" onClick={confirmDelete}><Trash2 size={16}/> Подтвердить удаление</button>
        </div>
      </div>}
    </section>
  </div>;
}

function PaymentModal({ students, onClose, onSave }) {
  const [f,setF]=useState({studentId:students[0]?.id||'',subject:students[0]?.subject||SUBJECTS[0],date:isoToday,amount:students[0]?.price||0,status:'unpaid',category:'Урок'}); const bind=k=>e=>setF(p=>({...p,[k]:e.target.value}));
  const st=students.find(s=>String(s.id)===String(f.studentId)); const allowed=[st?.subject,st?.secondSubject].filter(Boolean);
  useEffect(()=>{if(st&&f.category==='Урок')setF(p=>({...p,amount:getStudentPrice(st,p.subject),subject:allowed.includes(p.subject)?p.subject:(allowed[0]||SUBJECTS[0])}));},[f.studentId,f.category,f.subject,students]);
  return <Modal title="Новая финансовая запись" onClose={onClose}><form onSubmit={e=>{e.preventDefault();if(Number(f.amount)<0)return;onSave({...f,studentId:f.category==='Урок'?f.studentId:null,amount:Number(f.amount)});}}><div className="form-grid"><label>Категория<select value={f.category} onChange={bind('category')}><option>Урок</option><option>Другое</option></select></label>{f.category==='Урок'&&<><label>Ученик<select value={f.studentId} onChange={bind('studentId')}>{students.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</select></label><label>Предмет<select value={f.subject} onChange={e=>setF(p=>({...p,subject:e.target.value,amount:getStudentPrice(st,e.target.value)}))}>{(allowed.length?allowed:SUBJECTS).map(s=><option key={s}>{s}</option>)}</select></label></>}<label>Дата<input type="date" value={f.date} onChange={bind('date')}/></label><label>Сумма, ₽<input type="number" min="0" value={f.amount} onChange={bind('amount')}/></label><label>Статус<select value={f.status} onChange={bind('status')}><option value="unpaid">Не оплачено</option><option value="paid">Оплачено</option></select></label></div><div className="modal-actions"><button type="button" className="ghost" onClick={onClose}>Отмена</button><button className="primary" type="submit">Добавить запись</button></div></form></Modal>;
}

function StudentModal({ onClose, onSave, initial, title = 'Новый ученик', isEdit = false }) {
  const [f,setF]=useState(() => initial ? {
    name: initial.name || '', subject: initial.subject || SUBJECTS[0], secondSubject: initial.secondSubject || '',
    grade: initial.grade || '', price: initial.price ?? '', priceSecond: initial.priceSecond ?? '',
    duration: initial.duration ?? '', durationSecond: initial.durationSecond ?? '',
    phone: initial.phone || '', parentPhone: initial.parentPhone || '', telemostLink: initial.telemostLink || '', yandexBoardLink: initial.yandexBoardLink || '', notes: initial.notes || ''
  } : {name:'',subject:SUBJECTS[0],secondSubject:'',grade:'',price:'',priceSecond:'',duration:'',durationSecond:'',phone:'',parentPhone:'',telemostLink:'',yandexBoardLink:'',notes:''});
  const bind=k=>e=>setF(p=>({...p,[k]:e.target.value}));
  const submit=e=>{
    e.preventDefault();
    if(!f.name.trim()||!f.grade.trim()||f.price===''||f.duration===''||(f.secondSubject&&(f.priceSecond===''||f.durationSecond===''))) return;
    onSave({...f,price:Number(f.price),priceSecond:f.secondSubject?Number(f.priceSecond):0,duration:Number(f.duration),durationSecond:f.secondSubject?Number(f.durationSecond):0});
  };
  return <Modal title={title} onClose={onClose}><form onSubmit={submit}><div className="form-grid">
    <label>Имя и фамилия*<input value={f.name} onChange={bind('name')} required/></label>
    <label>Предмет*<select value={f.subject} onChange={e=>setF(p=>({...p,subject:e.target.value,secondSubject:p.secondSubject===e.target.value?'':p.secondSubject}))} required>{SUBJECTS.map(s=><option key={s}>{s}</option>)}</select></label>
    <label>Второй предмет (необязательно)<select value={f.secondSubject} onChange={bind('secondSubject')}><option value="">Не выбран</option>{SUBJECTS.filter(s=>s!==f.subject).map(s=><option key={s}>{s}</option>)}</select></label>
    <label>Класс*<input value={f.grade} onChange={bind('grade')} required/></label>
    <label>Цена за урок, ₽*<input type="number" min="0" value={f.price} onChange={bind('price')} required/></label>
    {f.secondSubject&&<label>Цена 2-го предмета, ₽*<input type="number" min="0" value={f.priceSecond} onChange={bind('priceSecond')} required/></label>}
    <label>Длительность, мин*<input type="number" min="15" value={f.duration} onChange={bind('duration')} required/></label>
    {f.secondSubject&&<label>Длительность 2-го предмета, мин*<input type="number" min="15" value={f.durationSecond} onChange={bind('durationSecond')} required/></label>}
    <label>Номер ученика<input value={f.phone} onChange={bind('phone')}/></label>
    <label>Номер родителя<input value={f.parentPhone} onChange={bind('parentPhone')}/></label>
    <label className="wide">Ссылка на Яндекс Телемост<input type="url" value={f.telemostLink} onChange={bind('telemostLink')} placeholder="Вставьте ссылку на Телемост" /></label>
    <label className="wide">Ссылка на Яндекс Доску<input type="url" value={f.yandexBoardLink} onChange={bind('yandexBoardLink')} placeholder="Вставьте ссылку на Яндекс Доску" /></label>
    <label className="wide">Заметки<textarea value={f.notes} onChange={bind('notes')} rows="3"/></label>
  </div><div className="modal-actions"><button type="button" className="ghost" onClick={onClose}>Отмена</button><button className="primary" type="submit">{isEdit ? 'Сохранить изменения' : 'Добавить ученика'}</button></div></form></Modal>;
}

function LessonModal({ students, initialDate = localDateKey(new Date()), onClose, onSave }) {
  const [error,setError]=useState('');
  const ds=students[0];
  const [f,setF]=useState({studentId:ds?.id||'',subject:ds?.subject||SUBJECTS[0],date:initialDate,time:'16:00',duration:getStudentDuration(ds,ds?.subject)||60,repeatWeekly:false,repeatDays:[],repeatUntil:localDateKey(addMonths(new Date(),1)),dayTimes:{},dayDurations:{},topic:'',status:'planned'});
  useEffect(()=>{
    const st=students.find(s=>String(s.id)===String(f.studentId));
    if(st){
      const allowed=[st.subject,st.secondSubject].filter(Boolean);
      setF(p=>{const subject=allowed.includes(p.subject)?p.subject:(allowed[0]||SUBJECTS[0]);return {...p,subject,duration:getStudentDuration(st,subject)||60};});
    }
  },[f.studentId,students]);
  const bind=k=>e=>setF(p=>({...p,[k]:e.target.value}));
  const toggleDay=d=>setF(p=>{
    const key=String(d); const next=p.repeatDays.includes(d)?p.repeatDays.filter(x=>x!==d):[...p.repeatDays,d].sort((a,b)=>a-b);
    const dayTimes={...p.dayTimes}; const dayDurations={...p.dayDurations};
    if(next.includes(d)){ if(!dayTimes[key]) dayTimes[key]=p.time||'16:00'; if(!dayDurations[key]) dayDurations[key]=p.duration||60; }
    else { delete dayTimes[key]; delete dayDurations[key]; }
    return {...p,repeatDays:next,dayTimes,dayDurations};
  });
  const setDayTime=(d,time)=>setF(p=>({...p,dayTimes:{...p.dayTimes,[String(d)]:time}}));
  return <Modal title="Новое занятие" onClose={onClose}>
    <form onSubmit={e=>{e.preventDefault();const r=onSave({...f,studentId:f.studentId,duration:Number(f.duration),dayTimes:f.dayTimes,dayDurations:f.dayDurations});if(r?.error)setError(r.error);}}>
      <div className="form-grid">
        {error&&<div className="form-error wide">{error}</div>}
        <label>Ученик<select value={f.studentId} onChange={bind('studentId')}>{students.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</select></label>
        <label className="wide">Ссылка на Яндекс Телемост<input value={students.find(s=>String(s.id)===String(f.studentId))?.telemostLink || ''} readOnly placeholder="Ссылка пока не указана" onClick={e=>{if(e.currentTarget.value) e.currentTarget.select();}} /></label>
        <label className="wide">Ссылка на Яндекс Доску<input value={students.find(s=>String(s.id)===String(f.studentId))?.yandexBoardLink || ''} readOnly placeholder="Ссылка пока не указана" onClick={e=>{if(e.currentTarget.value) e.currentTarget.select();}} /></label>
        <label>Предмет<select value={f.subject} onChange={bind('subject')}>{(()=>{const st=students.find(s=>String(s.id)===String(f.studentId));const allowed=[st?.subject,st?.secondSubject].filter(Boolean);return (allowed.length?allowed:SUBJECTS).map(s=><option key={s}>{s}</option>);})()}</select></label>
        {!f.repeatWeekly&&<><label>Дата<input type="date" value={f.date} onChange={bind('date')}/></label><label>Время<input type="time" value={f.time} onChange={bind('time')}/></label></>}
        <label>Длительность, мин<input type="number" min="15" value={f.duration} onChange={bind('duration')}/></label>
        <div className="check-label wide"><span>Повторение</span><label className="inline-check"><input type="checkbox" checked={f.repeatWeekly} onChange={e=>setF(p=>({...p,repeatWeekly:e.target.checked}))}/> Повторять</label></div>
        {f.repeatWeekly&&<>
          <div className="weekday-picker wide"><span>Дни недели</span><div>{[[1,'Пн'],[2,'Вт'],[3,'Ср'],[4,'Чт'],[5,'Пт'],[6,'Сб'],[0,'Вс']].map(([d,l])=><button type="button" key={d} className={f.repeatDays.includes(d)?'day-chip active':'day-chip'} onClick={()=>toggleDay(d)}>{l}</button>)}</div></div>
          {f.repeatDays.map(d=>{const label={1:'Понедельник',2:'Вторник',3:'Среда',4:'Четверг',5:'Пятница',6:'Суббота',0:'Воскресенье'}[d];return <label className="day-time-field wide" key={d}>{label}<input type="time" value={f.dayTimes[String(d)]||'16:00'} onChange={e=>setDayTime(d,e.target.value)}/></label>;})}
        </>}
        <label>Повторять до<input type="date" min={isoToday} value={f.repeatUntil} onChange={bind('repeatUntil')}/></label>
        <label>Статус<select value={f.status} onChange={bind('status')}><option value="planned">Запланирован</option><option value="completed">Проведён</option></select></label>
        {!f.repeatWeekly&&<label className="wide">Тема урока<input value={f.topic} onChange={bind('topic')} /></label>}
      </div>
      <div className="modal-actions"><button type="button" className="ghost" onClick={onClose}>Отмена</button><button className="primary" type="submit">Добавить урок</button></div>
    </form>
  </Modal>;
}

function LessonEditModal({ lesson, students, lessons, onClose, onSave, onDelete }) {
  const student = students.find(s => String(s.id) === String(lesson.studentId));
  const [error, setError] = useState('');
  const [moving, setMoving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteFollowing, setDeleteFollowing] = useState(false);
  const [f, setF] = useState({ ...lesson, duration: lesson.duration || getStudentDuration(student, lesson.subject) || 60 });
  const [attachmentViewer, setAttachmentViewer] = useState(null);
  const allowedSubjects = [student?.subject, student?.secondSubject].filter(Boolean);
  const bind = k => e => setF(prev => ({ ...prev, [k]: e.target.value }));
  const uid = React.useContext(AccountContext);
  const addHomeworkFiles = files => Promise.all([...files].map(file => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res({name:file.name,type:file.type,data:r.result,path:filePath(uid, file.name)}); r.onerror = rej; r.readAsDataURL(file); }))).then(items => setF(prev => ({ ...prev, homeworkAttachments: [...(prev.homeworkAttachments || []), ...items] })));
  function submit(e) {
    e.preventDefault();
    const start = toMinutes(f.time);
    const end = start + Number(f.duration || 60);
    const conflict = lessons.some(l => l.id !== lesson.id && l.date === f.date && l.status !== 'cancelled' && intervalsOverlap(start, end, toMinutes(l.time), toMinutes(l.time) + Number(l.duration || students.find(s => String(s.id) === String(l.studentId))?.duration || 60)));
    if (conflict) { setError('Это время занято, выберите другое'); return; }
    onSave({ ...f, studentId: f.studentId, duration: Number(f.duration || 60) });
  }
  return <Modal title={moving ? 'Перенести занятие' : 'Редактировать занятие'} onClose={onClose}>
    <form onSubmit={submit}>
      {moving && <div className="move-note"><ArrowRightLeft size={16} /> Выберите новую дату и время. Связанная финансовая запись тоже будет перенесена.</div>}
      <div className="form-grid">
        {error && <div className="form-error wide">{error}</div>}
        <label>Ученик<select value={f.studentId} disabled>{students.map(s => <option value={s.id} key={s.id}>{s.name}</option>)}</select></label>
        <label className="wide">Ссылка на Яндекс Телемост<input value={student?.telemostLink || ''} readOnly placeholder="Ссылка пока не указана" onClick={e=>{if(e.currentTarget.value) e.currentTarget.select();}} /></label>
        <label className="wide">Ссылка на Яндекс Доску<input value={student?.yandexBoardLink || ''} readOnly placeholder="Ссылка пока не указана" onClick={e=>{if(e.currentTarget.value) e.currentTarget.select();}} /></label>
        <label>Предмет<select value={f.subject} onChange={e=>setF(prev=>({...prev,subject:e.target.value,duration:getStudentDuration(student,e.target.value)||prev.duration||60}))}>{(allowedSubjects.length ? allowedSubjects : SUBJECTS).map(s => <option value={s} key={s}>{s}</option>)}</select></label>
        <label>Дата<input type="date" value={f.date} onChange={bind('date')} autoFocus={moving} /></label>
        <label>Время<input type="time" value={f.time} onChange={bind('time')} /></label>
        <label>Длительность, мин<input type="number" min="15" value={f.duration} onChange={bind('duration')} /></label>
        <label>Статус<select value={f.status} onChange={bind('status')}><option value="planned">Запланирован</option><option value="completed">Проведён</option>
          {f.status === 'cancelled' && <option value="cancelled" disabled>Ранее отменён</option>}
        </select></label>
        <label className="wide">Тема урока<input value={f.topic || ''} onChange={bind('topic')} /></label>
        <label className="wide">Домашнее задание<input value={f.homework || ''} onChange={bind('homework')} />{String(f.homework||'').trim() && <div className="homework-due-inline"><span>Срок сдачи ДЗ</span><input type="date" value={f.homeworkDue || ''} onChange={bind('homeworkDue')} /></div>}</label>
        <label className="wide">Картинки и файлы к ДЗ<input type="file" accept="image/*,.pdf,.doc,.docx,.txt" multiple onChange={e=>addHomeworkFiles(e.target.files||[])} /></label>
        {f.homeworkAttachments?.length>0&&<div className="image-preview-grid wide">{f.homeworkAttachments.map((a,i)=>a.type?.startsWith('image/')?<button type="button" className="attachment-preview-button" key={i} onClick={()=>setAttachmentViewer(a)}><AttachmentThumbnail attachment={a} /></button>:<button type="button" className="file-preview file-preview-button" key={i} onClick={()=>setAttachmentViewer(a)}>{a.name}</button>)}</div>}
        <label className="wide">Как прошёл урок<textarea value={f.comment || ''} onChange={bind('comment')} rows="3" /></label>
        <label className="wide">План на следующее занятие<textarea value={f.nextPlan || ''} onChange={bind('nextPlan')} rows="3" /></label>
      </div>
      {attachmentViewer&&<AttachmentViewer attachment={attachmentViewer} onClose={()=>setAttachmentViewer(null)} />}
      {deleteOpen && <div className="delete-confirm"><strong>Удалить занятие?</strong><span>Действие нельзя отменить.</span><label className="inline-check"><input type="checkbox" checked={deleteFollowing} onChange={e=>setDeleteFollowing(e.target.checked)} /> Удалить все последующие</label></div>}
      <div className="modal-actions">
        <button type="button" className="danger" onClick={() => { if(deleteOpen) { onDelete(lesson.id, deleteFollowing); } else setDeleteOpen(true); }}><Trash2 size={16} /> {deleteOpen ? 'Подтвердить удаление' : 'Удалить занятие'}</button>
        <button type="button" className="ghost" onClick={() => setMoving(v => !v)}><ArrowRightLeft size={16} /> {moving ? 'Отменить перенос' : 'Перенести занятие'}</button>
        <button type="button" className="ghost" onClick={onClose}>Закрыть</button>
        <button className="primary" type="submit">{moving ? 'Перенести занятие' : 'Сохранить изменения'}</button>
      </div>
    </form>
  </Modal>;
}

function HomeworkModal({ students, onClose, onSave, initial, title='Новое домашнее задание', isEdit=false }) {
  const [f,setF]=useState(() => initial ? { ...initial, studentId:initial.studentId, attachments:initial.attachments||[] } : {studentId:students[0]?.id||'',subject:students[0]?.subject||SUBJECTS[0],text:'',due:'',status:'pending',attachments:[]});
  const [attachmentViewer, setAttachmentViewer] = useState(null);
  const [attachmentDeleteTarget, setAttachmentDeleteTarget] = useState(null);
  useEffect(()=>{const st=students.find(s=>String(s.id)===String(f.studentId));if(st){const allowed=[st.subject,st.secondSubject].filter(Boolean);setF(p=>({...p,subject:allowed.includes(p.subject)?p.subject:(allowed[0]||SUBJECTS[0])}));}},[f.studentId,students]);
  const bind=k=>e=>setF(p=>({...p,[k]:e.target.value}));
  const uid = React.useContext(AccountContext);
  const addFiles=files=>Promise.all([...files].map(file=>new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res({name:file.name,type:file.type,data:r.result,path:filePath(uid, file.name)});r.onerror=rej;r.readAsDataURL(file)}))).then(items=>setF(p=>({...p,attachments:[...(p.attachments||[]),...items]})));
  const requestAttachmentDelete = attachment => { setAttachmentDeleteTarget(attachment); };
  const confirmAttachmentDelete = () => {
    const target = attachmentDeleteTarget;
    if (!target) return;
    setF(p => ({
      ...p,
      attachments: (p.attachments || []).filter(a => a !== target && !(a.path && target.path && a.path === target.path))
    }));
    setAttachmentDeleteTarget(null);
    setAttachmentViewer(null);
  };
  const hasContent = Boolean(String(f.text || '').trim() || (f.attachments || []).length);
  return <Modal title={title} onClose={onClose}>
    <form onSubmit={e=>{e.preventDefault();if(!hasContent||!f.studentId)return;onSave({...f,studentId:f.studentId});}}>
      <div className="form-grid">
        <label>Ученик (ФИО)*<select value={f.studentId} onChange={bind('studentId')}>{students.map(s=><option value={s.id} key={s.id}>{s.name}</option>)}</select></label>
        <label>Предмет<select value={f.subject} onChange={bind('subject')}>{(()=>{const st=students.find(s=>String(s.id)===String(f.studentId));const a=[st?.subject,st?.secondSubject].filter(Boolean);return (a.length?a:SUBJECTS).map(s=><option key={s}>{s}</option>);})()}</select></label>
        <label className="wide">Домашнее задание<textarea value={f.text} onChange={bind('text')} rows="4" placeholder="Можно оставить пустым, если задание — только фотография или файл"/></label>
        <label>Срок сдачи<input type="date" value={f.due} onChange={bind('due')}/></label>
        <label>Статус<select value={f.status} onChange={bind('status')}><option value="pending">Ожидает</option><option value="not_done">Не выполнено</option><option value="done">Выполнено</option></select></label>
        <label className="wide">Картинки и файлы к заданию<input type="file" accept="image/*,.pdf,.doc,.docx,.txt" multiple onChange={e=>addFiles(e.target.files||[])}/></label>
        {f.attachments?.length>0&&<div className="image-preview-grid wide">{f.attachments.map((a,i)=>a.type?.startsWith('image/')?<button type="button" className="attachment-preview-button" key={i} onClick={()=>setAttachmentViewer(a)}><AttachmentThumbnail attachment={a} /></button>:<button type="button" className="file-preview file-preview-button" key={i} onClick={()=>setAttachmentViewer(a)}>{a.name}</button>)}</div>}
        {!hasContent&&<div className="form-error wide">Добавьте текст или хотя бы одно вложение</div>}
      </div>
      <div className="modal-actions"><button type="button" className="ghost" onClick={onClose}>Отмена</button><button className="primary" type="submit">{isEdit ? 'Сохранить изменения' : 'Добавить ДЗ'}</button></div>
    </form>
    {attachmentViewer&&<AttachmentViewer attachment={attachmentViewer} onClose={()=>setAttachmentViewer(null)} canDelete={isEdit} onDelete={requestAttachmentDelete} />}
    {attachmentDeleteTarget&&<div className="attachment-delete-confirm" role="dialog" aria-modal="true">
      <div className="attachment-delete-confirm-card">
        <strong>Удалить вложение?</strong>
        <span>{String(attachmentDeleteTarget?.type || '').startsWith('image/') ? 'Фотография' : 'Файл'} будет удалён из этого домашнего задания.</span>
        <div className="modal-actions"><button type="button" className="ghost" onClick={()=>setAttachmentDeleteTarget(null)}>Отмена</button><button type="button" className="danger" onClick={confirmAttachmentDelete}><Trash2 size={16}/> Удалить вложение</button></div>
      </div>
    </div>}
  </Modal>;
}

function filePath(uid, name) {
  return uid + '/' + crypto.randomUUID() + '-' + name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100);
}

function AttachmentThumbnail({ attachment }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (attachment.data || !attachment.path) return;
    let active = true;
    let objectUrl;
    supabase.storage.from('homework-files').download(attachment.path).then(({ data, error }) => {
      if (active && !error) {
        objectUrl = URL.createObjectURL(data);
        setUrl(objectUrl);
      }
    });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [attachment]);
  return <img src={attachment.data || url || attachment.url || undefined} alt={attachment.name || 'Вложение'}/>;
}

function AttachmentViewer({ attachment, onClose, canDelete=false, onDelete }) {
  const isImage = String(attachment?.type || '').startsWith('image/');
  const [resolvedUrl, setResolvedUrl] = useState(attachment?.data || '');
  const [loading, setLoading] = useState(false);
  useEffect(()=>{
    let cancelled=false;
    let objectUrl;
    const load=async()=>{
      if (!resolvedUrl && attachment?.path) {
        setLoading(true);
        const { data, error } = await supabase.storage.from('homework-files').download(attachment.path);
        if (!cancelled && !error) {
          objectUrl = URL.createObjectURL(data);
          setResolvedUrl(objectUrl);
        }
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return ()=>{cancelled=true; if (objectUrl) URL.revokeObjectURL(objectUrl);};
  },[attachment]);
  const url = resolvedUrl || attachment?.url;
  return <div className="attachment-viewer-backdrop" onClick={onClose}>
    <div className="attachment-viewer" onClick={e=>e.stopPropagation()}>
      <div className="attachment-viewer-head"><b>{attachment?.name || 'Вложение'}</b><button type="button" className="icon-button" onClick={onClose}><X size={20}/></button></div>
      {isImage && url ? <div className="attachment-image-wrap"><img src={url} alt={attachment?.name || 'Вложение'}/></div> : <div className="attachment-file-body"><div className="file-viewer-icon">📄</div><strong>{attachment?.name || 'Файл'}</strong>{loading ? <span>Загрузка файла…</span> : <span>Файл нельзя просмотреть прямо в окне</span>}{url ? <a className="primary attachment-download" href={url} download={attachment?.name || 'file'} target="_blank" rel="noreferrer">Скачать файл</a> : <span className="muted">Файл ещё не загрузился в облако</span>}</div>}
      {isImage && !loading && !url && <div className="attachment-empty-state">Не удалось загрузить изображение</div>}
      {canDelete && <div className="attachment-viewer-bottom"><button type="button" className="danger" onClick={()=>onDelete?.(attachment)}><Trash2 size={16}/> Удалить {isImage ? 'фото' : 'файл'}</button></div>}
    </div>
  </div>;
}

function Modal({ title, onClose, children }) {
  return <div className="modal-backdrop"><div className="modal"><div className="modal-head"><h2>{title}</h2><button className="icon-button" onClick={onClose}><X size={20} /></button></div>{children}</div></div>;
}

function Badge({ status }) { return <span className={`badge badge-${status}`}>{status === 'completed' ? 'Проведён' : status === 'cancelled' ? 'Ранее отменён' : 'Запланирован'}</span>; }
function Empty({ text }) { return <div className="empty">{text}</div>; }
function initials(name = '') { return name.split(' ').filter(Boolean).map(x => x[0]).slice(0, 2).join('').toUpperCase(); }
function getStudentPrice(student, subject) {
  if (!student) return 0;
  return subject && subject === student.secondSubject ? Number(student.priceSecond || 0) : Number(student.price || 0);
}
function getStudentDuration(student, subject) {
  if (!student) return 60;
  return subject && subject === student.secondSubject ? Number(student.durationSecond || student.duration || 60) : Number(student.duration || 60);
}
function formatMoney(value) { return RUB.format(Number(value) || 0); }
function toMinutes(t = '00:00') { const [h, m] = t.split(':').map(Number); return h * 60 + m; }
function formatEndTime(t, duration) { const total = (toMinutes(t) + Number(duration || 60)) % (24 * 60); return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`; }
function intervalsOverlap(aStart, aEnd, bStart, bEnd) { return aStart < bEnd && bStart < aEnd; }
function formatDate(v) { return v ? new Date(v + 'T00:00:00').toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }) : '—'; }
function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
function addMonths(d, n) { const x = new Date(d); x.setMonth(x.getMonth() + n); return x; }
function startOfWeek(d) { const x = new Date(d); const day = x.getDay(); const diff = day === 0 ? -6 : 1 - day; x.setDate(x.getDate() + diff); x.setHours(0, 0, 0, 0); return x; }


function AuthScreen({ onLogin }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const email = import.meta.env.VITE_APP_LOGIN_EMAIL || '';
  const submit = async (e) => {
    e.preventDefault(); setError(''); setLoading(true);
    const { error: err } = await supabase.auth.signInWithPassword({ email, password });
    if (err) setError(err.status === 400 ? 'Неверный пароль.' : 'Не удалось подключиться к облаку. Повторите вход.'); else onLogin();
    setLoading(false);
  };
  return <div className="auth-page"><div className="auth-card card"><div className="brand-icon"><GraduationCap size={26}/></div><h1>Tutor Manager</h1><p>Личный кабинет</p><form onSubmit={submit}><label>Пароль<input autoFocus type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Введите пароль" required /></label>{error&&<div className="form-error">{error}</div>}<button className="primary" type="submit" disabled={loading}>{loading?'Проверка…':'Войти'}</button></form></div></div>;
}

function CloudApp() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sync, setSync] = useState(null);
  const prepared = React.useRef(null);

  useEffect(() => {
    let active = true;
    let authTimer;
    let loadTimer;
    const startLoading = () => {
      clearTimeout(loadTimer);
      setError('');
      setLoading(true);
      loadTimer = setTimeout(() => {
        if (!active) return;
        setError('Не удалось дождаться ответа Supabase. Проверьте подключение к интернету и доступность сервера базы данных, затем повторите подключение.');
        setLoading(false);
      }, 45000);
    };
    const finishLoading = () => {
      clearTimeout(loadTimer);
      if (active) setLoading(false);
    };
    const loadSession = async (next) => {
      if (!active) return;
      setSession(next);
      if (!next) {
        prepared.current = null;
        setSync(null);
        setError('');
        finishLoading();
        return;
      }
      startLoading();
      if (prepared.current?.uid !== next.user.id) setSync(null);
      try {
        const uid = next.user.id;
        if (prepared.current?.uid !== uid) {
          prepared.current = { uid, promise: connectSync(uid, fetchCloudData, sendChange) };
        }
        const connection = await prepared.current.promise;
        if (!active || prepared.current?.uid !== uid) return;
        setSync(connection);
        if (active) setError('');
      } catch (e) {
        if (active) setError('Не удалось загрузить данные. Проверьте подключение и повторите попытку.');
      } finally {
        finishLoading();
      }
    };
    if (!supabase) { setError('Не настроено подключение к Supabase. Создайте .env.local и укажите VITE_SUPABASE_URL и VITE_SUPABASE_PUBLISHABLE_KEY.'); setLoading(false); return; }
    startLoading();
    supabase.auth.getSession().then(({ data, error: err }) => {
      if (!active) return;
      if (err) throw err;
      return loadSession(data.session);
    }).catch(err => {
      if (active) setError('Не удалось подключиться к Supabase: ' + err.message);
      finishLoading();
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event, next) => {
      if (!active) return;
      // Initial loading is handled by getSession. Token refreshes must not
      // remount the app or reset the week the user is currently editing.
      if (event === 'INITIAL_SESSION') return;
      if (event === 'TOKEN_REFRESHED' || (next && prepared.current?.uid === next.user.id)) {
        setSession(next);
        return;
      }
      // Start Supabase requests after the auth callback has returned.
      clearTimeout(authTimer);
      authTimer = setTimeout(() => { void loadSession(next); }, 0);
    });
    return () => { active = false; clearTimeout(authTimer); clearTimeout(loadTimer); listener.subscription.unsubscribe(); };
  }, []);

  if (loading) return <div className="auth-page"><div className="auth-card card"><h1>Tutor Manager</h1><p>Подключение к облаку…</p></div></div>;
  if (error) return <div className="auth-page"><div className="auth-card card"><h1>Tutor Manager</h1><div className="form-error">{error}</div><button type="button" className="primary" onClick={() => window.location.reload()}>Повторить подключение</button></div></div>;
  if (!session) return <AuthScreen onLogin={() => {}} />;
  if (!sync) return <div className="auth-page"><div className="auth-card card"><h1>Tutor Manager</h1><p>Загрузка данных…</p></div></div>;
  return <AccountContext.Provider value={session.user.id}><LocalApp key={session.user.id} sync={sync} /></AccountContext.Provider>;
}

createRoot(document.getElementById('root')).render(<CloudApp />);
