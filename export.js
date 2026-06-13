const fs = require('fs');
const { initializeApp } = require('firebase/app');
const { getFirestore, collection, getDocs, query, orderBy } = require('firebase/firestore');

// CONFIGURATION

const firebaseConfig = {
    apiKey: "AIzaSyAoxDHrCrN7kC6afxqtlpD_qMmNOJp_eLw",
    authDomain: "monitoring-wifi-1d462.firebaseapp.com",
    projectId: "monitoring-wifi-1d462",
    storageBucket: "monitoring-wifi-1d462.firebasestorage.app",
    messagingSenderId: "602187394101",
    appId: "1:602187394101:web:e99271701c96fe56bf557c",
    measurementId: "G-G0N1Z83EHD"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

function getMLDiagnosis(rssi, latency, loss) {
    rssi = parseFloat(rssi);
    latency = parseFloat(latency);
    loss = parseFloat(loss);

    if (rssi <= -70 && loss >= 10) return "Noise tinggi / sinyal fluktuatif";
    if (rssi <= -75 && loss >= 5) return "Gangguan transmisi";
    if (latency >= 400 && loss >= 6 && rssi >= -60) return "Trafik penuh";
    if (latency >= 280 && loss >= 3) return "AP terlalu banyak client";
    if (latency >= 150) return "Banyak pengguna aktif";
    return "Jaringan stabil";
}

async function exportData() {
    console.log('⏳ Memulai pengambilan data dari Firestore...');
    
    try {
        const q = query(collection(db, "wifi_logs"), orderBy("timestamp", "asc"));
        const snapshot = await getDocs(q);
        
        if (snapshot.empty) {
            console.log('❌ Tidak ada data ditemukan di database.');
            return;
        }

        console.log(`📊 Ditemukan ${snapshot.size} data. Sedang mengonversi ke CSV...`);

        // Header CSV
        let csvContent = 'ID,Timestamp,Site,RSSI,Latency,Packet_Loss,Status,Diagnosis_ML\n';

        snapshot.forEach((doc) => {
            const data = doc.data();
            const timestamp = data.timestamp ? data.timestamp.toDate().toLocaleString() : 'N/A';
            const diagnosis = getMLDiagnosis(data.rssi, data.latency, data.packet_loss || 0);
            
            // Format baris CSV
            csvContent += `${doc.id},"${timestamp}",${data.site},${data.rssi},${data.latency},${data.packet_loss},${data.status},"${diagnosis}"\n`;
        });

        // Simpan ke file
        fs.writeFileSync('data_wifi_export.csv', csvContent);
        
        console.log('✅ Berhasil! Data telah disimpan ke file: data_wifi_export.csv');
        console.log('📂 Anda sekarang bisa membuka file tersebut di Excel.');
        process.exit();

    } catch (e) {
        console.error('❌ Error saat ekspor data:', e.message);
        process.exit(1);
    }
}

exportData();
