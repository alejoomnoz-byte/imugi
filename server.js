const express = require('express');
const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const session = require('express-session');
const bodyParser = require('body-parser');
const cors = require('cors');
const fs = require('fs');

const app = express();
const PORT = 3000;

// === CONFIGURACIÓN ===
app.use(cors());
app.use(bodyParser.json());
app.use(session({ 
  secret: 'imugi-secret-123', 
  resave: true, 
  saveUninitialized: true,
  cookie: { secure: false }
}));
app.use(passport.initialize());
app.use(passport.session());
app.use(express.static('.'));

// === ARCHIVOS DE DATOS ===
const USERS_FILE = 'users.json';
const TASKS_FILE = 'tasks.json';

let users = [];
let tasks = [];

// Cargar datos si existen
if (fs.existsSync(USERS_FILE)) {
  users = JSON.parse(fs.readFileSync(USERS_FILE, 'utf8'));
}
if (fs.existsSync(TASKS_FILE)) {
  tasks = JSON.parse(fs.readFileSync(TASKS_FILE, 'utf8'));
}

// === GOOGLE OAUTH ===
passport.use(new GoogleStrategy({
  clientID: '253290522973-js90i72p0lvt82kst09qci72rhph0fqg.apps.googleusercontent.com',  
  clientSecret: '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',    
  callbackURL: 'htpps://imugi-843f.vercel.app/auth/google/callback'
}, (accessToken, refreshToken, profile, done) => {
  let user = users.find(u => u.googleId === profile.id);
  
  if (!user) {
    user = {
      id: Date.now().toString(),
      googleId: profile.id,
      name: profile.displayName,
      email: profile.emails[0].value,
      photo: profile.photos[0].value,
      friends: [],
      createdAt: new Date().toISOString()
    };
    users.push(user);
    fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
    console.log('Nuevo usuario creado:', user.name);
  }
  
  return done(null, user);
}));

passport.serializeUser((user, done) => done(null, user.id));
passport.deserializeUser((id, done) => {
  const user = users.find(u => u.id === id);
  done(null, user);
});

// === RUTAS DE AUTENTICACIÓN ===
app.get('/auth/google', 
  passport.authenticate('google', { scope: ['profile', 'email'] })
);

app.get('/auth/google/callback',
  passport.authenticate('google', { failureRedirect: '/' }),
  (req, res) => {
    res.redirect('/');
  }
);

app.get('/api/user', (req, res) => {
  res.json(req.user || null);
});

app.post('/api/logout', (req, res) => {
  req.logout((err) => {
    if (err) return res.status(500).json({ error: err });
    res.json({ success: true });
  });
});

// === RUTAS DE TAREAS ===
app.get('/api/tasks', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'No autenticado' });
  const userTasks = tasks.filter(t => t.userId === req.user.id);
  res.json(userTasks);
});

app.post('/api/tasks', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'No autenticado' });
  
  const tarea = {
    ...req.body,
    id: Date.now(),
    userId: req.user.id,
    createdAt: new Date().toISOString()
  };
  
  tasks.push(tarea);
  fs.writeFileSync(TASKS_FILE, JSON.stringify(tasks, null, 2));
  res.json(tarea);
});

app.put('/api/tasks/:id', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'No autenticado' });
  
  const index = tasks.findIndex(t => t.id === parseInt(req.params.id) && t.userId === req.user.id);
  if (index === -1) return res.status(404).json({ error: 'Tarea no encontrada' });
  
  tasks[index] = { ...tasks[index], ...req.body };
  fs.writeFileSync(TASKS_FILE, JSON.stringify(tasks, null, 2));
  res.json(tasks[index]);
});

app.delete('/api/tasks/:id', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'No autenticado' });
  
  tasks = tasks.filter(t => !(t.id === parseInt(req.params.id) && t.userId === req.user.id));
  fs.writeFileSync(TASKS_FILE, JSON.stringify(tasks, null, 2));
  res.json({ success: true });
});

//  RUTAS DE AMIGOS 
app.get('/api/friends', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'No autenticado' });
  
  const friends = users.filter(u => req.user.friends.includes(u.id));
  res.json(friends);
});

app.get('/api/friends/search', (req, res) => {
  const { email } = req.query;
  const amigo = users.find(u => u.email === email);
  
  if (!amigo) return res.status(404).json({ error: 'Usuario no encontrado' });
  if (amigo.id === req.user.id) return res.status(400).json({ error: 'No puedes agregarte como amigo' });
  
  res.json(amigo);
});

app.post('/api/friends/:id', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'No autenticado' });
  
  const friend = users.find(u => u.id === req.params.id);
  if (!friend) return res.status(404).json({ error: 'Amigo no encontrado' });
  
  if (!req.user.friends.includes(friend.id)) {
    req.user.friends.push(friend.id);
    fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
  }
  
  res.json(friend);
});

app.delete('/api/friends/:id', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'No autenticado' });
  
  req.user.friends = req.user.friends.filter(id => id !== req.params.id);
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
  res.json({ success: true });
});

//  RUTAS DE ESTADÍSTICAS segun grok
app.get('/api/stats', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'No autenticado' });
  
  const userTasks = tasks.filter(t => t.userId === req.user.id);
  const completadas = userTasks.filter(t => t.completada).length;
  const total = userTasks.length;
  const rendimiento = total > 0 ? Math.round((completadas / total) * 100) : 0;

  // Estadísticas de amigos
  const amigosStats = req.user.friends.map(friendId => {
    const friend = users.find(u => u.id === friendId);
    if (!friend) return null;
    
    const friendTasks = tasks.filter(t => t.userId === friendId);
    const friendCompletadas = friendTasks.filter(t => t.completada).length;
    const friendTotal = friendTasks.length;
    const friendRendimiento = friendTotal > 0 ? Math.round((friendCompletadas / friendTotal) * 100) : 0;
    
    return { 
      id: friend.id,
      name: friend.name, 
      photo: friend.photo,
      rendimiento: friendRendimiento,
      tareasTotal: friendTotal
    };
  }).filter(Boolean);

  res.json({ 
    rendimiento, 
    total, 
    completadas, 
    amigos: amigosStats 
  });
});

// === INICIAR SERVIDOR ===
app.listen(PORT, () => {
  console.log(`🚀 IMUGI PRO corriendo en http://localhost:${PORT}`);
  console.log(`🔑 Login: http://localhost:${PORT}/auth/google`);
  console.log(`📝 Para agregar amigos, usa sus emails de Google`);
});