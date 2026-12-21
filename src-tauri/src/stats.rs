use crate::types::{Shared, StatsInner};
use std::sync::Arc;
use std::time::Duration;
use sysinfo::{Disks, Networks, System};

/// Polls sysinfo every two seconds on a dedicated thread so command handlers
/// stay instant and the expensive refresh never runs per-window.
pub fn spawn(shared: Arc<Shared>) {
    std::thread::spawn(move || {
        let mut sys = System::new();
        let mut disks = Disks::new_with_refreshed_list();
        let mut networks = Networks::new_with_refreshed_list();
        let host = System::host_name().unwrap_or_default();
        let os_name = System::name().unwrap_or_default();
        let os_version = System::os_version().unwrap_or_default();
        let os = format!("{os_name} {os_version}").trim().to_string();
        // Prime CPU counters so the first reading is meaningful.
        sys.refresh_cpu_usage();
        std::thread::sleep(Duration::from_millis(400));

        loop {
            sys.refresh_cpu_usage();
            sys.refresh_memory();
            disks.refresh(true);
            networks.refresh(true);

            let mut disk_used = 0u64;
            let mut disk_total = 0u64;
            for d in disks.iter() {
                disk_total += d.total_space();
                disk_used += d.total_space().saturating_sub(d.available_space());
            }

            let mut net_down = 0u64;
            let mut net_up = 0u64;
            for (_, n) in networks.iter() {
                net_down += n.received();
                net_up += n.transmitted();
            }

            {
                let mut st = shared.stats.lock().unwrap();
                *st = StatsInner {
                    cpu: sys.global_cpu_usage(),
                    memory_used: sys.used_memory(),
                    memory_total: sys.total_memory(),
                    disk_used,
                    disk_total,
                    uptime: System::uptime(),
                    net_down: net_down / 2,
                    net_up: net_up / 2,
                    host: host.clone(),
                    os: os.clone(),
                };
            }
            if let Ok(b) = crate::platform::battery() {
                *shared.battery.lock().unwrap() = b;
            }
            std::thread::sleep(Duration::from_secs(2));
        }
    });
}
