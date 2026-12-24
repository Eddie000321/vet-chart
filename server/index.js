require('dotenv').config();
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { randomUUID: uuidv4 } = require('node:crypto');
const morgan = require('morgan');
const promClient = require('prom-client');
const { Pool } = require('pg');
const { PrismaClient } = require('@prisma/client');
const {
  validateAppointmentStatus,
  validateBillStatus,
  validatePatientStatus,
} = require('./lib/validation');
const {
  mapBillCreateInput,
  mapBillUpdateInput,
  mapMedicalRecordCreateInput,
  mapMedicalRecordUpdateInput,
  mapPatientCreateInput,
  toDate,
} = require('./lib/dto');
const { requireWriteAccess } = require('./lib/authorization');
const { createBillNumberCounter, nextStoredBillNumber } = require('./lib/bill-numbers');
const {
  createDiagnosticsGuard,
  createPublicMutationGuard,
  diagnosticsAreAllowed,
} = require('./lib/public-safety');
const {
  DEPENDENCY_CONFLICT_STATUS,
  detachAppointmentFromBills,
  getOwnerDeleteConflict,
  getPatientDeleteConflict,
} = require('./lib/retention');

const app = express();
const PORT = process.env.PORT || 3001;
const JWT_SECRET = process.env.JWT_SECRET;
const USE_PRISMA = String(process.env.PERSIST || '').toLowerCase() === 'prisma';
const publicMutationGuard = createPublicMutationGuard(process.env);
const diagnosticsGuard = createDiagnosticsGuard(process.env);
const publicDiagnosticsAllowed = diagnosticsAreAllowed(process.env);
const changeClinicData = requireWriteAccess('clinicOperations');
const changeMedicalRecords = requireWriteAccess('medicalRecords');
const deletePermanently = requireWriteAccess('permanentDeletion');
const runWriteProbe = requireWriteAccess('diagnostics');
const nextMemoryBillNumber = createBillNumberCounter();
let prisma = null;
if (USE_PRISMA) {
  prisma = new PrismaClient();
}

if (!JWT_SECRET) {
  console.error('Missing required env JWT_SECRET. Set it in server/.env or environment.');
  process.exit(1);
}

// Middleware
app.use(cors());
app.use(morgan('combined'));
app.use(publicMutationGuard);
app.use(express.json());

// Basic health endpoint
app.get('/api/health', (req, res) => {
  const health = { status: 'ok' };
  if (publicDiagnosticsAllowed) {
    health.uptime = process.uptime();
    health.timestamp = new Date().toISOString();
  }
  res.json(health);
});

// Database health endpoint (PostgreSQL)
// Configurable pool
const PGPOOL_MAX = Number(process.env.PGPOOL_MAX || 10);
const PGPOOL_IDLE = Number(process.env.PGPOOL_IDLE || 30000);
const PGPOOL_CONN_TIMEOUT = Number(process.env.PGPOOL_CONN_TIMEOUT || 5000);
const dbPool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: PGPOOL_MAX,
  idleTimeoutMillis: PGPOOL_IDLE,
  connectionTimeoutMillis: PGPOOL_CONN_TIMEOUT,
  ssl: process.env.PGSSLMODE === 'require' ? { rejectUnauthorized: false } : undefined,
});

app.get('/api/db/health', diagnosticsGuard, async (req, res) => {
  const start = process.hrtime.bigint();
  try {
    const result = await dbPool.query('SELECT 1 as ok');
    const durationMs = Number((process.hrtime.bigint() - start) / 1000000n);
    if (typeof dbPingDurationMs !== 'undefined') {
      dbPingDurationMs.observe(durationMs);
      if (typeof dbPingSuccessTotal !== 'undefined') dbPingSuccessTotal.inc();
    }
    res.json({
      status: 'ok',
      latencyMs: durationMs,
      result: result.rows[0],
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    const durationMs = Number((process.hrtime.bigint() - start) / 1000000n);
    if (typeof dbPingDurationMs !== 'undefined') {
      dbPingDurationMs.observe(durationMs);
      if (typeof dbPingFailureTotal !== 'undefined') dbPingFailureTotal.inc();
    }
    res.status(503).json({
      status: 'error',
      latencyMs: durationMs,
      error: err.message,
    });
  }
});

// Prometheus metrics
const register = new promClient.Registry();
promClient.collectDefaultMetrics({ register });

const httpRequestDurationSeconds = new promClient.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'code'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2, 5]
});
register.registerMetric(httpRequestDurationSeconds);

// DB health metrics
const dbPingDurationMs = new promClient.Histogram({
  name: 'db_ping_duration_ms',
  help: 'Duration of DB health check in milliseconds',
  buckets: [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000]
});
const dbPingSuccessTotal = new promClient.Counter({
  name: 'db_ping_success_total',
  help: 'Total successful DB health checks'
});
const dbPingFailureTotal = new promClient.Counter({
  name: 'db_ping_failure_total',
  help: 'Total failed DB health checks'
});
register.registerMetric(dbPingDurationMs);
register.registerMetric(dbPingSuccessTotal);
register.registerMetric(dbPingFailureTotal);

app.use((req, res, next) => {
  const end = httpRequestDurationSeconds.startTimer({ method: req.method });
  res.on('finish', () => {
    end({ code: String(res.statusCode) });
  });
  next();
});

app.get('/metrics', diagnosticsGuard, async (req, res) => {
  try {
    res.set('Content-Type', register.contentType);
    res.end(await register.metrics());
  } catch (e) {
    res.status(500).end(e.message);
  }
});

// Add a root route for testing
app.get('/', (req, res) => {
  res.json({ message: 'VetChart EMR Server is running', status: 'OK' });
});

// In-memory database
const db = {
  users: [],
  owners: [],
  patients: [],
  medical_records: [],
  appointments: [],
  bills: []
};

// Initialize database with default data
const initDB = async () => {
  try {
    // Create default users
    const hashedPassword = bcrypt.hashSync('password', 10);
    
    db.users.push({
      id: uuidv4(),
      username: 'admin',
      email: 'admin@vetchart.com',
      password: hashedPassword,
      firstName: 'J',
      lastName: 'Han',
      roles: ['veterinarian', 'admin'],
      createdAt: new Date().toISOString()
    });
    
    db.users.push({
      id: uuidv4(),
      username: 'staff',
      email: 'staff@vetchart.com',
      password: hashedPassword,
      firstName: 'J',
      lastName: 'Lee',
      roles: ['staff'],
      createdAt: new Date().toISOString()
    });
    
    db.users.push({
      id: uuidv4(),
      username: 'vet',
      email: 'vet@vetchart.com',
      password: hashedPassword,
      firstName: 'Sarah',
      lastName: 'Wilson',
      roles: ['veterinarian'],
      createdAt: new Date().toISOString()
    });
    
    // Create example owners
    const owner1Id = uuidv4();
    const owner2Id = uuidv4();
    const owner3Id = uuidv4();
    const owner4Id = uuidv4();
    const owner5Id = uuidv4();
    
    db.owners.push({
      id: owner1Id,
      firstName: 'Sarah',
      lastName: 'Johnson',
      email: 'sarah.johnson@email.com',
      phone: '(555) 123-4567',
      address: '123 Oak Street, Springfield, IL 62701',
      notes: 'Prefers morning appointments. Has two dogs and one cat. Very attentive pet owner.',
      createdAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString() // 30 days ago
    });
    
    db.owners.push({
      id: owner2Id,
      firstName: 'Michael',
      lastName: 'Chen',
      email: 'michael.chen@email.com',
      phone: '(555) 234-5678',
      address: '456 Pine Avenue, Springfield, IL 62702',
      notes: 'Works late hours, prefers evening appointments. Very knowledgeable about pet care.',
      createdAt: new Date(Date.now() - 25 * 24 * 60 * 60 * 1000).toISOString() // 25 days ago
    });
    
    db.owners.push({
      id: owner3Id,
      firstName: 'Emily',
      lastName: 'Rodriguez',
      email: 'emily.rodriguez@email.com',
      phone: '(555) 345-6789',
      address: '789 Maple Drive, Springfield, IL 62703',
      notes: 'First-time pet owner. Needs extra guidance and reassurance during visits.',
      createdAt: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString() // 20 days ago
    });
    
    db.owners.push({
      id: owner4Id,
      firstName: 'David',
      lastName: 'Thompson',
      email: 'david.thompson@email.com',
      phone: '(555) 456-7890',
      address: '321 Elm Street, Springfield, IL 62704',
      notes: 'Travels frequently for work. Emergency contact is his neighbor Mrs. Smith (555) 999-1234.',
      createdAt: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString() // 15 days ago
    });
    
    db.owners.push({
      id: owner5Id,
      firstName: 'Lisa',
      lastName: 'Anderson',
      email: 'lisa.anderson@email.com',
      phone: '(555) 567-8901',
      address: '654 Cedar Lane, Springfield, IL 62705',
      notes: 'Senior citizen, may need assistance with pet handling. Very caring and dedicated owner.',
      createdAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString() // 10 days ago
    });
    
    // Additional owners for more comprehensive data
    const owner6Id = uuidv4();
    const owner7Id = uuidv4();
    const owner8Id = uuidv4();
    const owner9Id = uuidv4();
    const owner10Id = uuidv4();
    const owner11Id = uuidv4();
    const owner12Id = uuidv4();
    
    db.owners.push({
      id: owner6Id,
      firstName: 'Robert',
      lastName: 'Martinez',
      email: 'robert.martinez@email.com',
      phone: '(555) 678-9012',
      address: '987 Birch Street, Springfield, IL 62706',
      notes: 'Works from home, very flexible with appointment times. Has experience with multiple pets.',
      createdAt: new Date(Date.now() - 45 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.owners.push({
      id: owner7Id,
      firstName: 'Jennifer',
      lastName: 'Taylor',
      email: 'jennifer.taylor@email.com',
      phone: '(555) 789-0123',
      address: '246 Willow Avenue, Springfield, IL 62707',
      notes: 'Veterinary technician at another clinic. Very knowledgeable about pet care and medications.',
      createdAt: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.owners.push({
      id: owner8Id,
      firstName: 'Mark',
      lastName: 'Williams',
      email: 'mark.williams@email.com',
      phone: '(555) 890-1234',
      address: '135 Spruce Road, Springfield, IL 62708',
      notes: 'Recently moved from another state. Previous vet records available upon request.',
      createdAt: new Date(Date.now() - 35 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.owners.push({
      id: owner9Id,
      firstName: 'Amanda',
      lastName: 'Davis',
      email: 'amanda.davis@email.com',
      phone: '(555) 901-2345',
      address: '579 Poplar Drive, Springfield, IL 62709',
      notes: 'College student, limited budget. Interested in payment plans and preventive care packages.',
      createdAt: new Date(Date.now() - 22 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.owners.push({
      id: owner10Id,
      firstName: 'Christopher',
      lastName: 'Brown',
      email: 'christopher.brown@email.com',
      phone: '(555) 012-3456',
      address: '864 Hickory Lane, Springfield, IL 62710',
      notes: 'Breeder with multiple animals. Requires group appointment scheduling and bulk services.',
      createdAt: new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.owners.push({
      id: owner11Id,
      firstName: 'Nicole',
      lastName: 'Garcia',
      email: 'nicole.garcia@email.com',
      phone: '(555) 123-4567',
      address: '753 Magnolia Street, Springfield, IL 62711',
      notes: 'Rescue volunteer, often brings in stray animals. Very compassionate and dedicated to animal welfare.',
      createdAt: new Date(Date.now() - 75 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.owners.push({
      id: owner12Id,
      firstName: 'Kevin',
      lastName: 'Wilson',
      email: 'kevin.wilson@email.com',
      phone: '(555) 234-5678',
      address: '642 Sycamore Avenue, Springfield, IL 62712',
      notes: 'Elderly gentleman with mobility issues. May need assistance getting pets in/out of car.',
      createdAt: new Date(Date.now() - 120 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    // Create example patients
    const patient1Id = uuidv4();
    const patient2Id = uuidv4();
    const patient3Id = uuidv4();
    const patient4Id = uuidv4();
    const patient5Id = uuidv4();
    const patient6Id = uuidv4();
    const patient7Id = uuidv4();
    
    db.patients.push({
      id: patient1Id,
      name: 'Buddy',
      species: 'Dog',
      breed: 'Golden Retriever',
      age: 5,
      gender: 'Male',
      weight: 65,
      weightUnit: 'lbs',
      ownerId: owner1Id,
      assignedDoctor: 'J Han',
      handlingDifficulty: 'easy',
      createdAt: new Date(Date.now() - 28 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.patients.push({
      id: patient2Id,
      name: 'Whiskers',
      species: 'Cat',
      breed: 'Persian',
      age: 3,
      gender: 'Female',
      weight: 8,
      weightUnit: 'lbs',
      ownerId: owner1Id,
      assignedDoctor: 'J Lee',
      handlingDifficulty: 'medium',
      createdAt: new Date(Date.now() - 28 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.patients.push({
      id: patient3Id,
      name: 'Max',
      species: 'Dog',
      breed: 'German Shepherd',
      age: 7,
      gender: 'Male',
      weight: 75,
      weightUnit: 'lbs',
      ownerId: owner2Id,
      assignedDoctor: 'J Han',
      handlingDifficulty: 'hard',
      createdAt: new Date(Date.now() - 23 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.patients.push({
      id: patient4Id,
      name: 'Luna',
      species: 'Cat',
      breed: 'Siamese',
      age: 2,
      gender: 'Female',
      weight: 7,
      weightUnit: 'lbs',
      ownerId: owner3Id,
      assignedDoctor: 'Sarah Wilson',
      handlingDifficulty: 'easy',
      createdAt: new Date(Date.now() - 18 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.patients.push({
      id: patient5Id,
      name: 'Charlie',
      species: 'Dog',
      breed: 'Labrador',
      age: 4,
      gender: 'Male',
      weight: 70,
      weightUnit: 'lbs',
      ownerId: owner4Id,
      assignedDoctor: 'J Lee',
      handlingDifficulty: 'medium',
      createdAt: new Date(Date.now() - 13 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.patients.push({
      id: patient6Id,
      name: 'Bella',
      species: 'Dog',
      breed: 'Poodle',
      age: 6,
      gender: 'Female',
      weight: 45,
      weightUnit: 'lbs',
      ownerId: owner5Id,
      assignedDoctor: 'Michael Brown',
      handlingDifficulty: 'easy',
      createdAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.patients.push({
      id: patient7Id,
      name: 'Tweety',
      species: 'Bird',
      breed: 'Canary',
      age: 1,
      gender: 'Male',
      weight: 0.5,
      weightUnit: 'lbs',
      ownerId: owner3Id,
      assignedDoctor: 'Sarah Wilson',
      handlingDifficulty: 'hard',
      createdAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    // Additional patients for more comprehensive data
    const patient8Id = uuidv4();
    const patient9Id = uuidv4();
    const patient10Id = uuidv4();
    const patient11Id = uuidv4();
    const patient12Id = uuidv4();
    const patient13Id = uuidv4();
    const patient14Id = uuidv4();
    const patient15Id = uuidv4();
    const patient16Id = uuidv4();
    const patient17Id = uuidv4();
    const patient18Id = uuidv4();
    const patient19Id = uuidv4();
    const patient20Id = uuidv4();
    
    db.patients.push({
      id: patient8Id,
      name: 'Rocky',
      species: 'Dog',
      breed: 'Bulldog',
      age: 3,
      gender: 'Male',
      weight: 50,
      weightUnit: 'lbs',
      ownerId: owner6Id,
      assignedDoctor: 'J Han',
      handlingDifficulty: 'medium',
      status: 'active',
      createdAt: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.patients.push({
      id: patient9Id,
      name: 'Mittens',
      species: 'Cat',
      breed: 'Maine Coon',
      age: 6,
      gender: 'Female',
      weight: 12,
      weightUnit: 'lbs',
      ownerId: owner6Id,
      assignedDoctor: 'J Lee',
      handlingDifficulty: 'easy',
      status: 'active',
      createdAt: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.patients.push({
      id: patient10Id,
      name: 'Spike',
      species: 'Dog',
      breed: 'Rottweiler',
      age: 8,
      gender: 'Male',
      weight: 110,
      weightUnit: 'lbs',
      ownerId: owner7Id,
      assignedDoctor: 'Michael Brown',
      handlingDifficulty: 'hard',
      status: 'active',
      createdAt: new Date(Date.now() - 55 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.patients.push({
      id: patient11Id,
      name: 'Princess',
      species: 'Cat',
      breed: 'Ragdoll',
      age: 4,
      gender: 'Female',
      weight: 10,
      weightUnit: 'lbs',
      ownerId: owner8Id,
      assignedDoctor: 'Sarah Wilson',
      handlingDifficulty: 'easy',
      status: 'active',
      createdAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.patients.push({
      id: patient12Id,
      name: 'Gizmo',
      species: 'Hamster',
      breed: 'Syrian Hamster',
      age: 1,
      gender: 'Male',
      weight: 0.3,
      weightUnit: 'lbs',
      ownerId: owner9Id,
      assignedDoctor: 'Sarah Wilson',
      handlingDifficulty: 'medium',
      status: 'active',
      createdAt: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.patients.push({
      id: patient13Id,
      name: 'Nemo',
      species: 'Fish',
      breed: 'Goldfish',
      age: 2,
      gender: 'Male',
      weight: 0.1,
      weightUnit: 'lbs',
      ownerId: owner9Id,
      assignedDoctor: 'Sarah Wilson',
      handlingDifficulty: 'easy',
      status: 'active',
      createdAt: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.patients.push({
      id: patient14Id,
      name: 'Rex',
      species: 'Dog',
      breed: 'German Shepherd',
      age: 5,
      gender: 'Male',
      weight: 80,
      weightUnit: 'lbs',
      ownerId: owner10Id,
      assignedDoctor: 'J Han',
      handlingDifficulty: 'medium',
      status: 'active',
      createdAt: new Date(Date.now() - 85 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.patients.push({
      id: patient15Id,
      name: 'Duchess',
      species: 'Dog',
      breed: 'Poodle',
      age: 7,
      gender: 'Female',
      weight: 55,
      weightUnit: 'lbs',
      ownerId: owner10Id,
      assignedDoctor: 'J Lee',
      handlingDifficulty: 'easy',
      status: 'active',
      createdAt: new Date(Date.now() - 85 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.patients.push({
      id: patient16Id,
      name: 'Shadow',
      species: 'Cat',
      breed: 'Black Cat',
      age: 3,
      gender: 'Male',
      weight: 9,
      weightUnit: 'lbs',
      ownerId: owner11Id,
      assignedDoctor: 'J Han',
      handlingDifficulty: 'medium',
      status: 'active',
      createdAt: new Date(Date.now() - 70 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.patients.push({
      id: patient17Id,
      name: 'Snowball',
      species: 'Rabbit',
      breed: 'Holland Lop',
      age: 2,
      gender: 'Female',
      weight: 3,
      weightUnit: 'lbs',
      ownerId: owner11Id,
      assignedDoctor: 'Sarah Wilson',
      handlingDifficulty: 'easy',
      status: 'active',
      createdAt: new Date(Date.now() - 70 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.patients.push({
      id: patient18Id,
      name: 'Oscar',
      species: 'Dog',
      breed: 'Beagle',
      age: 9,
      gender: 'Male',
      weight: 30,
      weightUnit: 'lbs',
      ownerId: owner12Id,
      assignedDoctor: 'Michael Brown',
      handlingDifficulty: 'easy',
      status: 'active',
      createdAt: new Date(Date.now() - 115 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.patients.push({
      id: patient19Id,
      name: 'Cleo',
      species: 'Reptile',
      breed: 'Bearded Dragon',
      age: 4,
      gender: 'Female',
      weight: 1,
      weightUnit: 'lbs',
      ownerId: owner8Id,
      assignedDoctor: 'Sarah Wilson',
      handlingDifficulty: 'hard',
      status: 'active',
      createdAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.patients.push({
      id: patient20Id,
      name: 'Buster',
      species: 'Dog',
      breed: 'Jack Russell Terrier',
      age: 12,
      gender: 'Male',
      weight: 18,
      weightUnit: 'lbs',
      ownerId: owner12Id,
      assignedDoctor: 'J Lee',
      handlingDifficulty: 'medium',
      status: 'inactive',
      createdAt: new Date(Date.now() - 115 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    // Create example medical records
    db.medical_records.push({
      id: uuidv4(),
      patientId: patient1Id,
      visitDate: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0], // 7 days ago
      recordType: 'treatment',
      symptoms: 'Limping on right front leg, reluctant to play, whimpering when walking',
      diagnosis: 'Mild sprain in right front paw, likely from overexertion during play',
      treatment: 'Rest for 1 week, anti-inflammatory medication (Rimadyl 75mg twice daily), cold compress 10 minutes 3x daily',
      notes: 'Owner reports dog was playing fetch vigorously yesterday. Recommend limiting activity and follow-up in 1 week.',
      veterinarian: 'J Han',
      createdAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.medical_records.push({
      id: uuidv4(),
      patientId: patient2Id,
      visitDate: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString().split('T')[0], // 14 days ago
      recordType: 'treatment',
      symptoms: 'Excessive scratching, hair loss around ears, red irritated skin',
      diagnosis: 'Ear mites and secondary bacterial infection',
      treatment: 'Ear cleaning solution, antibiotic ear drops (Otomax) twice daily for 10 days, Elizabethan collar to prevent scratching',
      notes: 'Microscopic examination confirmed ear mites. Owner educated on proper ear cleaning technique.',
      veterinarian: 'J Han',
      createdAt: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.medical_records.push({
      id: uuidv4(),
      patientId: patient3Id,
      visitDate: new Date(Date.now() - 21 * 24 * 60 * 60 * 1000).toISOString().split('T')[0], // 21 days ago
      recordType: 'vaccine',
      symptoms: 'Annual wellness check, vaccinations due, appears healthy and active',
      diagnosis: 'Healthy adult dog, good body condition, all vital signs normal',
      treatment: 'DHPP booster vaccination, rabies vaccination, heartworm prevention (Heartgard Plus), flea/tick prevention',
      notes: 'Weight stable at 75lbs. Dental health good. Recommended annual dental cleaning. Next visit in 12 months.',
      veterinarian: 'J Lee',
      createdAt: new Date(Date.now() - 21 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.medical_records.push({
      id: uuidv4(),
      patientId: patient4Id,
      visitDate: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString().split('T')[0], // 3 days ago
      recordType: 'treatment',
      symptoms: 'Vomiting for 2 days, decreased appetite, lethargic behavior',
      diagnosis: 'Gastroenteritis, likely dietary indiscretion',
      treatment: 'Bland diet (boiled chicken and rice) for 3 days, probiotics, anti-nausea medication (Cerenia), monitor hydration',
      notes: 'Owner reports cat got into garbage. Symptoms improving. Recheck if not resolved in 48 hours.',
      veterinarian: 'J Han',
      createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.medical_records.push({
      id: uuidv4(),
      patientId: patient5Id,
      visitDate: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString().split('T')[0], // 1 day ago
      recordType: 'surgery',
      symptoms: 'Routine spay surgery, pre-operative examination',
      diagnosis: 'Healthy young female dog, cleared for elective surgery',
      treatment: 'Ovariohysterectomy performed successfully, post-operative pain management, Elizabethan collar, activity restriction',
      notes: 'Surgery completed without complications. Suture removal in 10-14 days. Owner given post-op care instructions.',
      veterinarian: 'J Lee',
      createdAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    // Additional medical records for comprehensive data
    db.medical_records.push({
      id: uuidv4(),
      patientId: patient8Id,
      visitDate: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      recordType: 'treatment',
      symptoms: 'Difficulty breathing, snoring loudly, exercise intolerance',
      diagnosis: 'Brachycephalic Obstructive Airway Syndrome (BOAS)',
      treatment: 'Weight management plan, avoid overheating, consider surgical correction if symptoms worsen',
      notes: 'Typical for bulldog breed. Owner educated on breed-specific respiratory issues.',
      veterinarian: 'J Han',
      createdAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.medical_records.push({
      id: uuidv4(),
      patientId: patient9Id,
      visitDate: new Date(Date.now() - 12 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      recordType: 'dental',
      symptoms: 'Bad breath, tartar buildup, difficulty eating hard food',
      diagnosis: 'Periodontal disease, grade 2',
      treatment: 'Professional dental cleaning under anesthesia, tooth extraction (2 molars), antibiotics, dental care instructions',
      notes: 'Owner advised on daily dental care routine. Recheck in 6 months.',
      veterinarian: 'J Lee',
      createdAt: new Date(Date.now() - 12 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.medical_records.push({
      id: uuidv4(),
      patientId: patient10Id,
      visitDate: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      recordType: 'treatment',
      symptoms: 'Limping on left hind leg, swelling around knee joint, reluctant to climb stairs',
      diagnosis: 'Cranial cruciate ligament rupture',
      treatment: 'Surgical repair scheduled, pain management (Tramadol), strict rest, physical therapy post-surgery',
      notes: 'Large breed dog, common injury. Surgery successful. 8-week recovery period.',
      veterinarian: 'Michael Brown',
      createdAt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.medical_records.push({
      id: uuidv4(),
      patientId: patient11Id,
      visitDate: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      recordType: 'vaccine',
      symptoms: 'Annual wellness examination, vaccinations due',
      diagnosis: 'Healthy adult cat, slight overweight condition',
      treatment: 'FVRCP booster, rabies vaccination, weight management diet recommended',
      notes: 'Weight: 10lbs (ideal 8-9lbs). Diet plan provided. Very calm during examination.',
      veterinarian: 'Sarah Wilson',
      createdAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.medical_records.push({
      id: uuidv4(),
      patientId: patient12Id,
      visitDate: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      recordType: 'treatment',
      symptoms: 'Wet tail, diarrhea, lethargy, decreased appetite',
      diagnosis: 'Proliferative ileitis (wet tail disease)',
      treatment: 'Antibiotics (Enrofloxacin), probiotics, supportive care, isolation from other hamsters',
      notes: 'Common in young hamsters. Owner educated on proper hygiene and cage cleaning.',
      veterinarian: 'Sarah Wilson',
      createdAt: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.medical_records.push({
      id: uuidv4(),
      patientId: patient14Id,
      visitDate: new Date(Date.now() - 45 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      recordType: 'treatment',
      symptoms: 'Excessive scratching, red inflamed skin, hair loss on flanks',
      diagnosis: 'Atopic dermatitis, environmental allergies',
      treatment: 'Antihistamines, medicated shampoo, hypoallergenic diet trial, environmental management',
      notes: 'Allergy testing recommended. Seasonal pattern noted. Good response to treatment.',
      veterinarian: 'J Han',
      createdAt: new Date(Date.now() - 45 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.medical_records.push({
      id: uuidv4(),
      patientId: patient16Id,
      visitDate: new Date(Date.now() - 25 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      recordType: 'surgery',
      symptoms: 'Routine neuter surgery, pre-operative examination',
      diagnosis: 'Healthy young male cat, cleared for surgery',
      treatment: 'Castration performed successfully, post-operative monitoring, pain management',
      notes: 'Surgery without complications. Elizabethan collar for 7 days. Suture check in 10 days.',
      veterinarian: 'J Han',
      createdAt: new Date(Date.now() - 25 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.medical_records.push({
      id: uuidv4(),
      patientId: patient18Id,
      visitDate: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      recordType: 'treatment',
      symptoms: 'Increased thirst and urination, weight loss despite good appetite',
      diagnosis: 'Diabetes mellitus',
      treatment: 'Insulin therapy (Vetsulin), dietary management, blood glucose monitoring',
      notes: 'Senior dog, well-controlled with treatment. Owner trained on insulin administration.',
      veterinarian: 'Michael Brown',
      createdAt: new Date(Date.now() - 60 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.medical_records.push({
      id: uuidv4(),
      patientId: patient19Id,
      visitDate: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      recordType: 'treatment',
      symptoms: 'Lethargy, loss of appetite, dark coloration',
      diagnosis: 'Impaction, inadequate UVB lighting',
      treatment: 'Warm baths, dietary adjustment, proper UVB lighting setup, calcium supplementation',
      notes: 'Husbandry issues addressed. Owner educated on proper reptile care requirements.',
      veterinarian: 'Sarah Wilson',
      createdAt: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    // Create example appointments
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const dayAfterTomorrow = new Date(today);
    dayAfterTomorrow.setDate(dayAfterTomorrow.getDate() + 2);
    
    db.appointments.push({
      id: uuidv4(),
      patientId: patient1Id,
      date: today.toISOString().split('T')[0],
      time: '09:00',
      duration: 30,
      reason: 'Follow-up examination for paw sprain, check healing progress',
      status: 'scheduled',
      notes: 'Recheck right front paw mobility and pain level',
      veterinarian: 'J Han',
      createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.appointments.push({
      id: uuidv4(),
      patientId: patient6Id,
      date: today.toISOString().split('T')[0],
      time: '10:30',
      duration: 60,
      reason: 'Annual wellness examination and vaccinations',
      status: 'scheduled',
      notes: 'Due for DHPP and rabies boosters, dental examination needed',
      veterinarian: 'J Lee',
      createdAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.appointments.push({
      id: uuidv4(),
      patientId: patient2Id,
      date: today.toISOString().split('T')[0],
      time: '14:00',
      duration: 30,
      reason: 'Ear recheck after mite treatment, assess healing',
      status: 'scheduled',
      notes: 'Check ear canal for mites and infection resolution',
      veterinarian: 'J Han',
      createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.appointments.push({
      id: uuidv4(),
      patientId: patient7Id,
      date: tomorrow.toISOString().split('T')[0],
      time: '11:00',
      duration: 30,
      reason: 'New patient examination and health assessment',
      status: 'scheduled',
      notes: 'First visit for young canary, general health check',
      veterinarian: 'J Lee',
      createdAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.appointments.push({
      id: uuidv4(),
      patientId: patient5Id,
      date: dayAfterTomorrow.toISOString().split('T')[0],
      time: '15:30',
      duration: 30,
      reason: 'Post-operative suture removal after spay surgery',
      status: 'scheduled',
      notes: 'Remove sutures, check incision healing, clear for normal activity',
      veterinarian: 'J Lee',
      createdAt: new Date().toISOString()
    });
    
    // Add some completed appointments from the past
    db.appointments.push({
      id: uuidv4(),
      patientId: patient3Id,
      date: new Date(Date.now() - 21 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      time: '10:00',
      duration: 60,
      reason: 'Annual wellness examination and vaccinations',
      status: 'completed',
      notes: 'Completed annual exam, all vaccinations up to date',
      veterinarian: 'J Lee',
      createdAt: new Date(Date.now() - 22 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.appointments.push({
      id: uuidv4(),
      patientId: patient4Id,
      date: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      time: '16:00',
      duration: 30,
      reason: 'Sick visit for vomiting and lethargy',
      status: 'completed',
      notes: 'Diagnosed with gastroenteritis, treatment plan provided',
      veterinarian: 'J Han',
      createdAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    // Additional appointments for comprehensive data
    const nextWeek = new Date(today);
    nextWeek.setDate(nextWeek.getDate() + 7);
    const lastWeek = new Date(today);
    lastWeek.setDate(lastWeek.getDate() - 7);
    
    // Today's appointments
    db.appointments.push({
      id: uuidv4(),
      patientId: patient8Id,
      date: today.toISOString().split('T')[0],
      time: '11:30',
      duration: 30,
      reason: 'Follow-up for breathing issues, weight check',
      status: 'scheduled',
      notes: 'Monitor respiratory symptoms, discuss weight management progress',
      veterinarian: 'J Han',
      createdAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.appointments.push({
      id: uuidv4(),
      patientId: patient12Id,
      date: today.toISOString().split('T')[0],
      time: '15:00',
      duration: 30,
      reason: 'Recheck after wet tail treatment',
      status: 'scheduled',
      notes: 'Assess recovery from proliferative ileitis',
      veterinarian: 'Sarah Wilson',
      createdAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    // Tomorrow's appointments
    db.appointments.push({
      id: uuidv4(),
      patientId: patient9Id,
      date: tomorrow.toISOString().split('T')[0],
      time: '09:30',
      duration: 60,
      reason: 'Dental cleaning follow-up and oral examination',
      status: 'scheduled',
      notes: 'Check healing after tooth extractions, assess oral health',
      veterinarian: 'J Lee',
      createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.appointments.push({
      id: uuidv4(),
      patientId: patient11Id,
      date: tomorrow.toISOString().split('T')[0],
      time: '14:30',
      duration: 30,
      reason: 'Weight management consultation and diet adjustment',
      status: 'scheduled',
      notes: 'Evaluate weight loss progress, adjust diet plan if needed',
      veterinarian: 'Sarah Wilson',
      createdAt: new Date(Date.now() - 1 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    // Day after tomorrow
    db.appointments.push({
      id: uuidv4(),
      patientId: patient14Id,
      date: dayAfterTomorrow.toISOString().split('T')[0],
      time: '10:00',
      duration: 45,
      reason: 'Allergy testing and treatment plan review',
      status: 'scheduled',
      notes: 'Discuss allergy test results, adjust treatment protocol',
      veterinarian: 'J Han',
      createdAt: new Date().toISOString()
    });
    
    db.appointments.push({
      id: uuidv4(),
      patientId: patient16Id,
      date: dayAfterTomorrow.toISOString().split('T')[0],
      time: '16:30',
      duration: 30,
      reason: 'Post-surgical suture removal',
      status: 'scheduled',
      notes: 'Remove sutures from neuter surgery, check incision healing',
      veterinarian: 'J Han',
      createdAt: new Date().toISOString()
    });
    
    // Next week appointments
    db.appointments.push({
      id: uuidv4(),
      patientId: patient18Id,
      date: nextWeek.toISOString().split('T')[0],
      time: '09:00',
      duration: 30,
      reason: 'Diabetes management check, blood glucose monitoring',
      status: 'scheduled',
      notes: 'Review insulin dosage, check blood sugar levels',
      veterinarian: 'Michael Brown',
      createdAt: new Date().toISOString()
    });
    
    db.appointments.push({
      id: uuidv4(),
      patientId: patient19Id,
      date: nextWeek.toISOString().split('T')[0],
      time: '11:00',
      duration: 45,
      reason: 'Reptile wellness examination and husbandry review',
      status: 'scheduled',
      notes: 'Assess recovery from impaction, review habitat setup',
      veterinarian: 'Sarah Wilson',
      createdAt: new Date().toISOString()
    });
    
    // Past appointments (completed)
    db.appointments.push({
      id: uuidv4(),
      patientId: patient10Id,
      date: lastWeek.toISOString().split('T')[0],
      time: '13:00',
      duration: 90,
      reason: 'Cruciate ligament surgery',
      status: 'completed',
      notes: 'Surgery successful, post-op instructions given',
      veterinarian: 'Michael Brown',
      createdAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    db.appointments.push({
      id: uuidv4(),
      patientId: patient15Id,
      date: new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      time: '10:30',
      duration: 60,
      reason: 'Annual wellness examination and vaccinations',
      status: 'completed',
      notes: 'All vaccinations up to date, excellent health',
      veterinarian: 'J Lee',
      createdAt: new Date(Date.now() - 16 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    // Cancelled appointments
    db.appointments.push({
      id: uuidv4(),
      patientId: patient17Id,
      date: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      time: '14:00',
      duration: 30,
      reason: 'Routine check-up and nail trimming',
      status: 'cancelled',
      notes: 'Owner cancelled due to scheduling conflict',
      veterinarian: 'Sarah Wilson',
      createdAt: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    // No-show appointments
    db.appointments.push({
      id: uuidv4(),
      patientId: patient20Id,
      date: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      time: '15:30',
      duration: 30,
      reason: 'Senior wellness examination',
      status: 'no-show',
      notes: 'Patient did not show up for appointment',
      veterinarian: 'J Lee',
      createdAt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
    });
    
    console.log('Database initialized successfully');
  } catch (error) {
    console.error('Database initialization error:', error);
  }
};

// Authentication middleware
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return res.status(401).json({ error: 'Access denied' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      return res.status(403).json({ error: 'Invalid token' });
    }
    req.user = user;
    next();
  });
};

// Auth routes
app.post('/api/auth/login', async (req, res) => {
  try {
    const { username, password } = req.body;
    
    const user = db.users.find(u => u.email === username);
    
    if (!user || !bcrypt.compareSync(password, user.password)) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    const token = jwt.sign(
      { id: user.id, username: user.username, roles: user.roles },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    const { password: _, ...userWithoutPassword } = user;
    res.json({ token, user: userWithoutPassword });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/auth/me', authenticateToken, async (req, res) => {
  try {
    const user = db.users.find(u => u.id === req.user.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    const { password: _, ...userWithoutPassword } = user;
    res.json(userWithoutPassword);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Owner routes
app.get('/api/owners', authenticateToken, async (req, res) => {
  try {
    if (USE_PRISMA) {
      const owners = await prisma.owner.findMany({ orderBy: { createdAt: 'desc' } });
      return res.json(owners);
    }
    const owners = db.owners.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return res.json(owners);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/owners', authenticateToken, changeClinicData, async (req, res) => {
  try {
    const { firstName, lastName, email, phone, address, notes } = req.body;
    if (USE_PRISMA) {
      const created = await prisma.owner.create({
        data: { firstName, lastName, email, phone, address, notes: notes || null },
      });
      return res.status(201).json(created);
    }
    const newOwner = {
      id: uuidv4(),
      firstName,
      lastName,
      email,
      phone,
      address,
      notes: notes || '',
      createdAt: new Date().toISOString()
    };
    db.owners.push(newOwner);
    return res.status(201).json(newOwner);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/owners/:id', authenticateToken, async (req, res) => {
  try {
    if (USE_PRISMA) {
      const owner = await prisma.owner.findUnique({ where: { id: req.params.id } });
      if (!owner) return res.status(404).json({ error: 'Owner not found' });
      return res.json(owner);
    }
    const owner = db.owners.find(o => o.id === req.params.id);
    if (!owner) {
      return res.status(404).json({ error: 'Owner not found' });
    }
    return res.json(owner);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/owners/:id', authenticateToken, deletePermanently, async (req, res) => {
  try {
    const ownerId = req.params.id;
    if (USE_PRISMA) {
      const [patientCount, billCount] = await Promise.all([
        prisma.patient.count({ where: { ownerId } }),
        prisma.bill.count({ where: { ownerId } }),
      ]);
      const conflict = getOwnerDeleteConflict({
        patients: patientCount,
        bills: billCount,
      });
      if (conflict) return res.status(DEPENDENCY_CONFLICT_STATUS).json(conflict);
      const existing = await prisma.owner.findUnique({ where: { id: ownerId } });
      if (!existing) return res.status(404).json({ error: 'Owner not found' });
      await prisma.owner.delete({ where: { id: ownerId } });
      return res.json({ message: 'Owner deleted successfully' });
    }
    const ownerIndex = db.owners.findIndex(o => o.id === ownerId);
    if (ownerIndex === -1) {
      return res.status(404).json({ error: 'Owner not found' });
    }
    const conflict = getOwnerDeleteConflict({
      patients: db.patients.filter(p => p.ownerId === ownerId).length,
      bills: db.bills.filter(b => b.ownerId === ownerId).length,
    });
    if (conflict) return res.status(DEPENDENCY_CONFLICT_STATUS).json(conflict);
    db.owners.splice(ownerIndex, 1);
    return res.json({ message: 'Owner deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/owners/:id', authenticateToken, changeClinicData, async (req, res) => {
  try {
    const ownerId = req.params.id;
    const { firstName, lastName, email, phone, address, notes } = req.body;
    if (USE_PRISMA) {
      const updated = await prisma.owner.update({
        where: { id: ownerId },
        data: { firstName, lastName, email, phone, address, notes: notes || null },
      });
      return res.json(updated);
    }
    const ownerIndex = db.owners.findIndex(o => o.id === ownerId);
    if (ownerIndex === -1) {
      return res.status(404).json({ error: 'Owner not found' });
    }
    const updatedOwner = {
      ...db.owners[ownerIndex],
      firstName,
      lastName,
      email,
      phone,
      address,
      notes: notes || ''
    };
    db.owners[ownerIndex] = updatedOwner;
    return res.json(updatedOwner);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Patient routes
app.get('/api/patients', authenticateToken, async (req, res) => {
  try {
    if (USE_PRISMA) {
      const patients = await prisma.patient.findMany({
        orderBy: { createdAt: 'desc' },
        include: { owner: true },
      });
      return res.json(patients);
    }
    const patientsWithOwners = db.patients
      .map(patient => {
        const owner = db.owners.find(o => o.id === patient.ownerId);
        return { ...patient, owner: owner || null };
      })
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return res.json(patientsWithOwners);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/patients', authenticateToken, changeClinicData, async (req, res) => {
  try {
    const patientData = mapPatientCreateInput(req.body);
    const statusError = validatePatientStatus(patientData.status);
    if (statusError) {
      return res.status(400).json({ error: statusError.message, details: statusError });
    }
    if (USE_PRISMA) {
      const created = await prisma.patient.create({
        data: patientData,
        include: { owner: true },
      });
      return res.status(201).json(created);
    }
    const newPatient = {
      id: uuidv4(),
      ...patientData,
      createdAt: new Date().toISOString()
    };
    db.patients.push(newPatient);
    const owner = db.owners.find(o => o.id === patientData.ownerId);
    const patientWithOwner = { ...newPatient, owner: owner || null };
    return res.status(201).json(patientWithOwner);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/patients/:id', authenticateToken, async (req, res) => {
  try {
    if (USE_PRISMA) {
      const patient = await prisma.patient.findUnique({
        where: { id: req.params.id },
        include: { owner: true },
      });
      if (!patient) return res.status(404).json({ error: 'Patient not found' });
      return res.json(patient);
    }
    const patient = db.patients.find(p => p.id === req.params.id);
    if (!patient) {
      return res.status(404).json({ error: 'Patient not found' });
    }
    const owner = db.owners.find(o => o.id === patient.ownerId);
    const patientWithOwner = { ...patient, owner: owner || null };
    return res.json(patientWithOwner);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/patients/:id', authenticateToken, changeClinicData, async (req, res) => {
  try {
    const patientId = req.params.id;
    const { name, species, breed, age, gender, weight, ownerId, weightUnit, status, assignedDoctor, handlingDifficulty } = req.body;
    const statusError = validatePatientStatus(status);
    if (statusError) {
      return res.status(400).json({ error: statusError.message, details: statusError });
    }
    if (USE_PRISMA) {
      const updated = await prisma.patient.update({
        where: { id: patientId },
        data: {
          name,
          species,
          breed,
          age,
          gender,
          weight,
          ownerId,
          weightUnit: weightUnit || 'lbs',
          status: status || 'active',
          assignedDoctor: assignedDoctor || null,
          handlingDifficulty: handlingDifficulty || null,
        },
        include: { owner: true },
      });
      return res.json(updated);
    }
    const patientIndex = db.patients.findIndex(p => p.id === patientId);
    if (patientIndex === -1) {
      return res.status(404).json({ error: 'Patient not found' });
    }
    const updatedPatient = {
      ...db.patients[patientIndex],
      name,
      species,
      breed,
      age,
      gender,
      weight,
      ownerId,
      weightUnit: weightUnit || 'lbs',
      status: status || db.patients[patientIndex].status || 'active',
      assignedDoctor: assignedDoctor || '',
      handlingDifficulty: handlingDifficulty || null
    };
    db.patients[patientIndex] = updatedPatient;
    const owner = db.owners.find(o => o.id === ownerId);
    const patientWithOwner = { ...updatedPatient, owner: owner || null };
    return res.json(patientWithOwner);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/patients/:id', authenticateToken, deletePermanently, async (req, res) => {
  try {
    const patientId = req.params.id;
    if (USE_PRISMA) {
      const [recordCount, appointmentCount, billCount] = await Promise.all([
        prisma.medicalRecord.count({ where: { patientId } }),
        prisma.appointment.count({ where: { patientId } }),
        prisma.bill.count({ where: { patientId } }),
      ]);
      const conflict = getPatientDeleteConflict({
        medicalRecords: recordCount,
        appointments: appointmentCount,
        bills: billCount,
      });
      if (conflict) return res.status(DEPENDENCY_CONFLICT_STATUS).json(conflict);
      const existing = await prisma.patient.findUnique({ where: { id: patientId } });
      if (!existing) return res.status(404).json({ error: 'Patient not found' });
      await prisma.patient.delete({ where: { id: patientId } });
      return res.json({ message: 'Patient deleted successfully' });
    }
    const patientIndex = db.patients.findIndex(p => p.id === patientId);
    if (patientIndex === -1) {
      return res.status(404).json({ error: 'Patient not found' });
    }
    const conflict = getPatientDeleteConflict({
      medicalRecords: db.medical_records.filter(r => r.patientId === patientId).length,
      appointments: db.appointments.filter(a => a.patientId === patientId).length,
      bills: db.bills.filter(b => b.patientId === patientId).length,
    });
    if (conflict) return res.status(DEPENDENCY_CONFLICT_STATUS).json(conflict);
    db.patients.splice(patientIndex, 1);
    return res.json({ message: 'Patient deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Medical records routes
app.get('/api/records', authenticateToken, async (req, res) => {
  try {
    if (USE_PRISMA) {
      const records = await prisma.medicalRecord.findMany({
        include: { patient: true },
        orderBy: { visitDate: 'desc' },
      });
      return res.json(records);
    }
    const recordsWithPatients = db.medical_records
      .map(record => {
        const patient = db.patients.find(p => p.id === record.patientId);
        return { ...record, patient: patient || null };
      })
      .sort((a, b) => new Date(b.visitDate) - new Date(a.visitDate));
    return res.json(recordsWithPatients);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/records', authenticateToken, changeMedicalRecords, async (req, res) => {
  try {
    const recordData = mapMedicalRecordCreateInput(req.body);
    if (USE_PRISMA) {
      const created = await prisma.medicalRecord.create({
        data: recordData,
        include: { patient: true },
      });
      return res.status(201).json(created);
    }
    const newRecord = {
      id: uuidv4(),
      ...recordData,
      createdAt: new Date().toISOString()
    };
    db.medical_records.push(newRecord);
    const patient = db.patients.find(p => p.id === recordData.patientId);
    const recordWithPatient = { ...newRecord, patient: patient || null };
    return res.status(201).json(recordWithPatient);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/api/records/patient/:patientId', authenticateToken, async (req, res) => {
  try {
    if (USE_PRISMA) {
      const records = await prisma.medicalRecord.findMany({
        where: { patientId: req.params.patientId },
        include: { patient: true },
        orderBy: { visitDate: 'desc' },
      });
      return res.json(records);
    }
    const records = db.medical_records.filter(r => r.patientId === req.params.patientId);
    const recordsWithPatients = records
      .map(record => {
        const patient = db.patients.find(p => p.id === record.patientId);
        return { ...record, patient: patient || null };
      })
      .sort((a, b) => new Date(b.visitDate) - new Date(a.visitDate));
    return res.json(recordsWithPatients);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/records/:id', authenticateToken, changeMedicalRecords, async (req, res) => {
  try {
    const recordId = req.params.id;
    const recordData = mapMedicalRecordUpdateInput(req.body);
    if (USE_PRISMA) {
      const updated = await prisma.medicalRecord.update({
        where: { id: recordId },
        data: recordData,
        include: { patient: true },
      });
      return res.json(updated);
    }
    const recordIndex = db.medical_records.findIndex(r => r.id === recordId);
    if (recordIndex === -1) {
      return res.status(404).json({ error: 'Medical record not found' });
    }
    const updatedRecord = {
      ...db.medical_records[recordIndex],
      ...recordData,
      updatedAt: new Date().toISOString()
    };
    db.medical_records[recordIndex] = updatedRecord;
    const patient = db.patients.find(p => p.id === updatedRecord.patientId);
    const recordWithPatient = { ...updatedRecord, patient: patient || null };
    return res.json(recordWithPatient);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Dashboard stats route
app.get('/api/dashboard/stats', authenticateToken, async (req, res) => {
  try {
    if (USE_PRISMA) {
      // recent 10 records
      const recentRecords = await prisma.medicalRecord.findMany({
        include: { patient: true },
        orderBy: { createdAt: 'desc' },
        take: 10,
      });
      // today's appointments
      const now = new Date();
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      const todayAppointments = await prisma.appointment.count({
        where: {
          status: 'scheduled',
          date: { gte: start, lt: end },
        },
      });
      const totalPatients = await prisma.patient.count();
      const totalOwners = await prisma.owner.count();
      return res.json({ totalPatients, totalOwners, todayAppointments, recentRecords });
    }
    const recentRecords = db.medical_records
      .map(record => {
        const patient = db.patients.find(p => p.id === record.patientId);
        return { ...record, patient: patient || null };
      })
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 10);
    const today = new Date().toISOString().split('T')[0];
    const todayAppointments = db.appointments.filter(apt => apt.date === today && apt.status === 'scheduled').length;
    return res.json({ totalPatients: db.patients.length, totalOwners: db.owners.length, todayAppointments, recentRecords });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Appointment routes
app.get('/api/appointments', authenticateToken, async (req, res) => {
  try {
    if (USE_PRISMA) {
      const appts = await prisma.appointment.findMany({
        include: { patient: { include: { owner: true } } },
        orderBy: [{ date: 'desc' }, { time: 'desc' }],
      });
      return res.json(appts);
    }
    const appointmentsWithPatients = db.appointments.map(appointment => {
      const patient = db.patients.find(p => p.id === appointment.patientId);
      const patientWithOwner = patient ? {
        ...patient,
        owner: db.owners.find(o => o.id === patient.ownerId) || null
      } : null;
      
      return {
        ...appointment,
        patient: patientWithOwner
      };
    }).sort((a, b) => {
      const dateA = new Date(`${a.date}T${a.time}`);
      const dateB = new Date(`${b.date}T${b.time}`);
      return dateB.getTime() - dateA.getTime();
    });
    
    return res.json(appointmentsWithPatients);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/appointments', authenticateToken, changeClinicData, async (req, res) => {
  try {
    const { patientId, date, time, duration, reason, notes, veterinarian, status } = req.body;
    const statusError = validateAppointmentStatus(status);
    if (statusError) {
      return res.status(400).json({ error: statusError.message, details: statusError });
    }
    if (USE_PRISMA) {
      const created = await prisma.appointment.create({
        data: {
          patientId,
          date: toDate(date, 'date'),
          time,
          duration,
          reason,
          notes: notes || null,
          veterinarian,
          status: status || 'scheduled',
        },
        include: { patient: { include: { owner: true } } },
      });
      return res.status(201).json(created);
    }
    const newAppointment = {
      id: uuidv4(),
      patientId,
      date,
      time,
      duration,
      reason,
      notes,
      veterinarian,
      status: status || 'scheduled',
      createdAt: new Date().toISOString()
    };
    
    db.appointments.push(newAppointment);
    
    const patient = db.patients.find(p => p.id === patientId);
    const patientWithOwner = patient ? {
      ...patient,
      owner: db.owners.find(o => o.id === patient.ownerId) || null
    } : null;
    
    const appointmentWithPatient = {
      ...newAppointment,
      patient: patientWithOwner
    };
    
    return res.status(201).json(appointmentWithPatient);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/appointments/:id', authenticateToken, changeClinicData, async (req, res) => {
  try {
    const appointmentId = req.params.id;
    const { patientId, date, time, duration, reason, notes, veterinarian, status } = req.body;
    const statusError = validateAppointmentStatus(status);
    if (statusError) {
      return res.status(400).json({ error: statusError.message, details: statusError });
    }
    if (USE_PRISMA) {
      const updated = await prisma.appointment.update({
        where: { id: appointmentId },
        data: { patientId, date: toDate(date, 'date'), time, duration, reason, notes: notes || null, veterinarian, status },
        include: { patient: { include: { owner: true } } },
      });
      return res.json(updated);
    }
    const appointmentIndex = db.appointments.findIndex(a => a.id === appointmentId);
    
    if (appointmentIndex === -1) {
      return res.status(404).json({ error: 'Appointment not found' });
    }
    
    const updatedAppointment = {
      ...db.appointments[appointmentIndex],
      patientId,
      date,
      time,
      duration,
      reason,
      notes,
      veterinarian,
      status
    };
    
    db.appointments[appointmentIndex] = updatedAppointment;
    
    const patient = db.patients.find(p => p.id === patientId);
    const patientWithOwner = patient ? {
      ...patient,
      owner: db.owners.find(o => o.id === patient.ownerId) || null
    } : null;
    
    const appointmentWithPatient = {
      ...updatedAppointment,
      patient: patientWithOwner
    };
    
    return res.json(appointmentWithPatient);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.patch('/api/appointments/:id/status', authenticateToken, changeClinicData, async (req, res) => {
  try {
    const appointmentId = req.params.id;
    const { status } = req.body;
    const statusError = validateAppointmentStatus(status);
    if (statusError || !status) {
      return res.status(400).json({
        error: statusError?.message || 'status is required',
        details: statusError || { field: 'status', message: 'status is required' },
      });
    }
    if (USE_PRISMA) {
      const updated = await prisma.appointment.update({
        where: { id: appointmentId },
        data: { status },
        include: { patient: { include: { owner: true } } },
      });
      return res.json(updated);
    }
    const appointmentIndex = db.appointments.findIndex(a => a.id === appointmentId);
    
    if (appointmentIndex === -1) {
      return res.status(404).json({ error: 'Appointment not found' });
    }
    
    db.appointments[appointmentIndex].status = status;
    
    const appointment = db.appointments[appointmentIndex];
    const patient = db.patients.find(p => p.id === appointment.patientId);
    const patientWithOwner = patient ? {
      ...patient,
      owner: db.owners.find(o => o.id === patient.ownerId) || null
    } : null;
    
    const appointmentWithPatient = {
      ...appointment,
      patient: patientWithOwner
    };
    
    return res.json(appointmentWithPatient);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/appointments/:id', authenticateToken, changeClinicData, async (req, res) => {
  try {
    const appointmentId = req.params.id;
    if (USE_PRISMA) {
      const existing = await prisma.appointment.findUnique({ where: { id: appointmentId } });
      if (!existing) return res.status(404).json({ error: 'Appointment not found' });
      await prisma.appointment.delete({ where: { id: appointmentId } });
      return res.json({ message: 'Appointment deleted successfully' });
    }
    const appointmentIndex = db.appointments.findIndex(a => a.id === appointmentId);
    if (appointmentIndex === -1) {
      return res.status(404).json({ error: 'Appointment not found' });
    }
    detachAppointmentFromBills(db.bills, appointmentId);
    db.appointments.splice(appointmentIndex, 1);
    return res.json({ message: 'Appointment deleted successfully' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Bills API Routes
app.get('/api/bills', authenticateToken, async (req, res) => {
  try {
    if (USE_PRISMA) {
      const bills = await prisma.bill.findMany({
        include: { owner: true, patient: true, appointment: true },
        orderBy: { createdAt: 'desc' },
      });
      return res.json(bills);
    }
    const bills = db.bills.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const populatedBills = bills.map((bill) => {
      const owner = db.owners.find(o => o.id === bill.ownerId);
      const patient = db.patients.find(p => p.id === bill.patientId);
      const appointment = bill.appointmentId ? db.appointments.find(a => a.id === bill.appointmentId) : null;
      const medicalRecords = db.medical_records.filter(r => bill.medicalRecordIds.includes(r.id));
      return { ...bill, owner, patient, appointment, medicalRecords };
    });
    return res.json(populatedBills);
  } catch (error) {
    console.error('Error fetching bills:', error);
    res.status(500).json({ message: 'Failed to fetch bills' });
  }
});

app.post('/api/bills', authenticateToken, changeClinicData, async (req, res) => {
  try {
    const statusError = validateBillStatus(req.body?.status || 'draft');
    if (statusError) {
      return res.status(400).json({ error: statusError.message, details: statusError });
    }
    const billData = mapBillCreateInput(req.body);
    if (USE_PRISMA) {
      const billNumber = await nextStoredBillNumber(prisma);
      const created = await prisma.bill.create({
        data: {
          billNumber,
          ...billData,
        },
        include: { owner: true, patient: true, appointment: true },
      });
      return res.status(201).json(created);
    }
    const billNumber = nextMemoryBillNumber();
    const timestamp = new Date().toISOString();
    const newBill = {
      id: uuidv4(),
      billNumber,
      ...billData,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    db.bills.push(newBill);
    const owner = db.owners.find(o => o.id === billData.ownerId);
    const patient = db.patients.find(p => p.id === billData.patientId);
    const appointment = billData.appointmentId ? db.appointments.find(a => a.id === billData.appointmentId) : null;
    const medicalRecords = db.medical_records.filter(r => billData.medicalRecordIds.includes(r.id));
    const populatedBill = { ...newBill, owner, patient, appointment, medicalRecords };
    return res.status(201).json(populatedBill);
  } catch (error) {
    if (error instanceof TypeError) {
      return res.status(400).json({ code: 'INVALID_REQUEST', error: error.message });
    }
    console.error('Error creating bill:', error);
    return res.status(500).json({ message: 'Failed to create bill' });
  }
});

app.get('/api/bills/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    if (USE_PRISMA) {
      const bill = await prisma.bill.findUnique({
        where: { id },
        include: { owner: true, patient: true, appointment: true },
      });
      if (!bill) return res.status(404).json({ message: 'Bill not found' });
      return res.json(bill);
    }
    const bill = db.bills.find(b => b.id === id);
    if (!bill) {
      return res.status(404).json({ message: 'Bill not found' });
    }
    const owner = db.owners.find(o => o.id === bill.ownerId);
    const patient = db.patients.find(p => p.id === bill.patientId);
    const appointment = bill.appointmentId ? db.appointments.find(a => a.id === bill.appointmentId) : null;
    const medicalRecords = db.medical_records.filter(r => bill.medicalRecordIds.includes(r.id));
    const populatedBill = { ...bill, owner, patient, appointment, medicalRecords };
    return res.json(populatedBill);
  } catch (error) {
    console.error('Error fetching bill:', error);
    res.status(500).json({ message: 'Failed to fetch bill' });
  }
});

app.put('/api/bills/:id', authenticateToken, changeClinicData, async (req, res) => {
  try {
    const { id } = req.params;
    const statusError = validateBillStatus(req.body?.status);
    if (statusError) {
      return res.status(400).json({ message: statusError.message, details: statusError });
    }
    const updateData = mapBillUpdateInput(req.body);
    if (USE_PRISMA) {
      const updated = await prisma.bill.update({
        where: { id },
        data: updateData,
        include: { owner: true, patient: true, appointment: true },
      });
      return res.json(updated);
    }
    const billIndex = db.bills.findIndex(b => b.id === id);
    if (billIndex === -1) {
      return res.status(404).json({ message: 'Bill not found' });
    }
    const updatedBill = {
      ...db.bills[billIndex],
      ...updateData,
      updatedAt: new Date().toISOString(),
    };
    db.bills[billIndex] = updatedBill;
    const owner = db.owners.find(o => o.id === updatedBill.ownerId);
    const patient = db.patients.find(p => p.id === updatedBill.patientId);
    const appointment = updatedBill.appointmentId ? db.appointments.find(a => a.id === updatedBill.appointmentId) : null;
    const medicalRecords = db.medical_records.filter(r => updatedBill.medicalRecordIds.includes(r.id));
    const populatedBill = { ...updatedBill, owner, patient, appointment, medicalRecords };
    return res.json(populatedBill);
  } catch (error) {
    if (error instanceof TypeError) {
      return res.status(400).json({ code: 'INVALID_REQUEST', error: error.message });
    }
    console.error('Error updating bill:', error);
    return res.status(500).json({ message: 'Failed to update bill' });
  }
});

app.delete('/api/bills/:id', authenticateToken, deletePermanently, async (req, res) => {
  try {
    const { id } = req.params;
    if (USE_PRISMA) {
      const existing = await prisma.bill.findUnique({ where: { id } });
      if (!existing) return res.status(404).json({ message: 'Bill not found' });
      await prisma.bill.delete({ where: { id } });
      return res.json({ message: 'Bill deleted successfully' });
    }
    const billIndex = db.bills.findIndex(b => b.id === id);
    if (billIndex === -1) {
      return res.status(404).json({ message: 'Bill not found' });
    }
    db.bills.splice(billIndex, 1);
    return res.json({ message: 'Bill deleted successfully' });
  } catch (error) {
    console.error('Error deleting bill:', error);
    res.status(500).json({ message: 'Failed to delete bill' });
  }
});

app.get('/api/bills/owner/:ownerId', authenticateToken, async (req, res) => {
  try {
    const { ownerId } = req.params;
    if (USE_PRISMA) {
      const bills = await prisma.bill.findMany({
        where: { ownerId },
        include: { owner: true, patient: true, appointment: true },
        orderBy: { createdAt: 'desc' },
      });
      return res.json(bills);
    }
    const bills = db.bills.filter(b => b.ownerId === ownerId).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const populatedBills = bills.map((bill) => {
      const owner = db.owners.find(o => o.id === bill.ownerId);
      const patient = db.patients.find(p => p.id === bill.patientId);
      const appointment = bill.appointmentId ? db.appointments.find(a => a.id === bill.appointmentId) : null;
      const medicalRecords = db.medical_records.filter(r => bill.medicalRecordIds.includes(r.id));
      return { ...bill, owner, patient, appointment, medicalRecords };
    });
    return res.json(populatedBills);
  } catch (error) {
    console.error('Error fetching bills by owner:', error);
    res.status(500).json({ message: 'Failed to fetch bills' });
  }
});

app.get('/api/bills/patient/:patientId', authenticateToken, async (req, res) => {
  try {
    const { patientId } = req.params;
    if (USE_PRISMA) {
      const bills = await prisma.bill.findMany({
        where: { patientId },
        include: { owner: true, patient: true, appointment: true },
        orderBy: { createdAt: 'desc' },
      });
      return res.json(bills);
    }
    const bills = db.bills.filter(b => b.patientId === patientId).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const populatedBills = bills.map((bill) => {
      const owner = db.owners.find(o => o.id === bill.ownerId);
      const patient = db.patients.find(p => p.id === bill.patientId);
      const appointment = bill.appointmentId ? db.appointments.find(a => a.id === bill.appointmentId) : null;
      const medicalRecords = db.medical_records.filter(r => bill.medicalRecordIds.includes(r.id));
      return { ...bill, owner, patient, appointment, medicalRecords };
    });
    return res.json(populatedBills);
  } catch (error) {
    console.error('Error fetching bills by patient:', error);
    res.status(500).json({ message: 'Failed to fetch bills' });
  }
});

// --- DB test endpoints (protected) ---
let probeTableReady = false;
async function ensureProbeTable() {
  if (probeTableReady) return;
  await dbPool.query(
    'CREATE TABLE IF NOT EXISTS db_probes (id BIGSERIAL PRIMARY KEY, payload JSONB, created_at TIMESTAMPTZ DEFAULT now())'
  );
  probeTableReady = true;
}

app.post('/api/db/test-write', diagnosticsGuard, authenticateToken, runWriteProbe, async (req, res) => {
  const count = Math.max(1, Math.min(1000, Number((req.query.count || (req.body && req.body.count)) || 1)));
  const payloadSize = Math.max(0, Math.min(100000, Number((req.query.payloadSize || (req.body && req.body.payloadSize)) || 0)));
  const payload = payloadSize > 0 ? { data: 'x'.repeat(payloadSize) } : { ok: true };
  try {
    await ensureProbeTable();
    const start = process.hrtime.bigint();
    for (let i = 0; i < count; i++) {
      await dbPool.query('INSERT INTO db_probes (payload, created_at) VALUES ($1, now())', [payload]);
    }
    const durationMs = Number((process.hrtime.bigint() - start) / 1000000n);
    res.json({ status: 'ok', inserted: count, latencyMs: durationMs });
  } catch (err) {
    res.status(500).json({ status: 'error', error: err.message });
  }
});

app.get('/api/db/test-scan', diagnosticsGuard, authenticateToken, async (req, res) => {
  const limit = Math.max(1, Math.min(1000, Number(req.query.limit || 50)));
  try {
    const start = process.hrtime.bigint();
    // Sort by created_at to align with indexing exercise and EXPLAIN scripts
    const result = await dbPool.query(
      'SELECT id, created_at FROM db_probes ORDER BY created_at DESC LIMIT $1',
      [limit]
    );
    const durationMs = Number((process.hrtime.bigint() - start) / 1000000n);
    res.json({ status: 'ok', rows: result.rowCount, latencyMs: durationMs });
  } catch (err) {
    if (err && err.code === '42P01') {
      return res.status(404).json({
        status: 'not_initialized',
        error: 'DB probe table is not initialized',
      });
    }
    res.status(500).json({ status: 'error', error: err.message });
  }
});

// Initialize database and start server
initDB().then(() => {
  const server = app.listen(PORT, () => {
    console.log(`VetChart EMR Server running on port ${server.address().port}`);
  });
}).catch(error => {
  console.error('Failed to initialize database:', error);
});

module.exports = app;
