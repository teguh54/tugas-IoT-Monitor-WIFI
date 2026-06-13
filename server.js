const mqtt = require('mqtt');
const https = require('https');
const { initializeApp } = require('firebase/app');
const { getFirestore, collection, addDoc, serverTimestamp, onSnapshot } = require('firebase/firestore');

// ==========================================
// CONFIGURATION (Sama dengan index.html)
// ==========================================
const firebaseConfig = {
    apiKey: "AIzaSyAoxDHrCrN7kC6afxqtlpD_qMmNOJp_eLw",
    authDomain: "monitoring-wifi-1d462.firebaseapp.com",
    projectId: "monitoring-wifi-1d462",
    storageBucket: "monitoring-wifi-1d462.firebasestorage.app",
    messagingSenderId: "602187394101",
    appId: "1:602187394101:web:e99271701c96fe56bf557c",
    measurementId: "G-G0N1Z83EHD"
};

const broker = 'wss://e27b7e05553246b49e9b168bbe79a965.s1.eu.hivemq.cloud:8884/mqtt';
const mqttOptions = {
    username: 'teguh',
    password: 'Teguh123',
    reconnectPeriod: 2000
};

// ==========================================
// TELEGRAM NOTIFICATION CONFIGURATION
// ==========================================
const TELEGRAM_TOKEN = '8126127525:AAFaX6axltx6QlSAR1nyW7BoEavqDIZHCLQ'; // Masukkan Token Bot Telegram Anda di sini
const TELEGRAM_CHAT_ID = '6237832155'; // Masukkan Chat ID Telegram Anda di sini
const OFFLINE_TIMEOUT = 120000; // Batas waktu offline (120000 ms = 2 menit)

// Pemetaan Nama Site dan Node ID agar notifikasi mudah diidentifikasi
const siteConfig = {
    site1: { name: 'Site Alpha', node: 'IOT-NODE-001' },
    site2: { name: 'Site Bravo', node: 'IOT-NODE-002' },
    site3: { name: 'Site Gamma', node: 'IOT-NODE-003' }
};

// Pencatatan waktu respon terakhir dan status keaktifan node
const lastSeen = {
    site1: Date.now(),
    site2: Date.now(),
    site3: Date.now()
};

const siteStatus = {
    site1: 'ONLINE',
    site2: 'ONLINE',
    site3: 'ONLINE'
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

// Mendengarkan perubahan nama site di Firestore secara real-time
onSnapshot(collection(db, "site_configs"), (snapshot) => {
    snapshot.forEach((doc) => {
        const siteId = doc.id;
        const data = doc.data();
        if (siteConfig[siteId]) {
            siteConfig[siteId].name = data.name || siteConfig[siteId].name;
            siteConfig[siteId].node = data.node || siteConfig[siteId].node;
            console.log(`🔄 [Firestore Sync] Nama site '${siteId}' diperbarui menjadi '${siteConfig[siteId].name}'`);
        }
    });
}, (error) => {
    console.error("❌ Gagal mendengarkan perubahan nama site di Firestore:", error.message);
});

// Initialize MQTT
const client = mqtt.connect(broker, mqttOptions);

// Fungsi mengirim notifikasi ke Telegram menggunakan modul bawaan HTTPS (ringan & tanpa dependency tambahan)
function sendTelegramAlert(message) {
    if (!TELEGRAM_TOKEN || !TELEGRAM_CHAT_ID || TELEGRAM_TOKEN.includes('YOUR_')) {
        console.log('⚠️ Notifikasi Telegram aktif namun Token/Chat ID belum diisi.');
        return;
    }

    const payload = JSON.stringify({
        chat_id: TELEGRAM_CHAT_ID,
        text: message,
        parse_mode: 'Markdown'
    });

    const options = {
        hostname: 'api.telegram.org',
        port: 443,
        path: `/bot${TELEGRAM_TOKEN}/sendMessage`,
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(payload)
        }
    };

    const req = https.request(options, (res) => {
        let responseData = '';
        res.on('data', (chunk) => { responseData += chunk; });
        res.on('end', () => {
            if (res.statusCode === 200) {
                console.log('🔔 Notifikasi Telegram berhasil dikirim!');
            } else {
                console.error(`❌ Gagal mengirim Telegram. Status: ${res.statusCode}, Response: ${responseData}`);
            }
        });
    });

    req.on('error', (e) => {
        console.error('❌ Request error Telegram:', e.message);
    });

    req.write(payload);
    req.end();
}

// Cek status keaktifan node secara berkala setiap 30 detik
setInterval(() => {
    const now = Date.now();
    for (const siteId in lastSeen) {
        if (now - lastSeen[siteId] > OFFLINE_TIMEOUT && siteStatus[siteId] === 'ONLINE') {
            siteStatus[siteId] = 'OFFLINE';

            const siteInfo = siteConfig[siteId] || { name: 'Unknown Site', node: siteId.toUpperCase() };
            const alertMessage = `🚨 *PEMBERITAHUAN GANGGUAN IOT* 🚨\n\n` +
                `🖥️ *Nama Site:* \`${siteInfo.name}\`\n` +
                `🆔 *Node ID:* \`${siteInfo.node}\`\n` +
                `⚠️ *Status:* *OFFLINE / DISCONNECTED*\n` +
                `🕒 *Detail:* Tidak mengirimkan data/heartbeat selama lebih dari ${OFFLINE_TIMEOUT / 1000} detik.\n\n` +
                `🔌 *Rekomendasi Tindakan:* Silakan periksa catu daya ESP32, jangkauan sinyal WiFi utama, atau konektivitas internet pada Access Point (AP) di lokasi tersebut.`;

            sendTelegramAlert(alertMessage);
        }
    }
}, 30000);

client.on('connect', () => {
    console.log('🚀 MQTT Worker Connected to Broker');
    client.subscribe('wifi/#');
});

client.on('message', async (topic, message) => {
    try {
        const data = JSON.parse(message.toString());
        console.log(`📩 Message received from ${data.site}: RSSI ${data.rssi}`);

        const siteId = data.site;
        if (lastSeen[siteId] !== undefined) {
            lastSeen[siteId] = Date.now();

            // Pemicu notifikasi saat node yang offline kembali online
            if (siteStatus[siteId] === 'OFFLINE') {
                siteStatus[siteId] = 'ONLINE';
                const siteInfo = siteConfig[siteId] || { name: 'Unknown Site', node: siteId.toUpperCase() };
                const recoveryMessage = `✅ *NODE KEMBALI ONLINE* ✅\n\n` +
                    `🖥️ *Nama Site:* \`${siteInfo.name}\`\n` +
                    `🆔 *Node ID:* \`${siteInfo.node}\`\n` +
                    `⚡ *Status:* *RECOVERED / ONLINE*\n` +
                    `🕒 *Waktu Re-koneksi:* ${new Date().toLocaleTimeString()}`;

                sendTelegramAlert(recoveryMessage);
            }
        }

        // Pilihan 2 Aktif: Browser langsung menyimpan ke Firestore.
        // Bagian di bawah ini dinonaktifkan di server untuk mencegah duplikasi data saat server & browser berjalan bersamaan.
        /*
        await addDoc(collection(db, "wifi_logs"), {
            site: data.site,
            rssi: data.rssi,
            latency: data.latency,
            packet_loss: data.packet_loss,
            status: data.status,
            timestamp: serverTimestamp()
        });

        console.log(`✅ Data synced to Firebase at ${new Date().toLocaleTimeString()}`);
        */
        console.log(`✅ Data diproses untuk pemantauan detak jantung (heartbeat).`);
    } catch (e) {
        console.error('❌ Error processing message:', e.message);
    }
});

client.on('error', (err) => {
    console.error('MQTT Connection Error:', err);
});
