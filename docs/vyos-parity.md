# Parity with VyOS versions

This page is generated. Don't edit it. Run `npm run fields` in `frontend/` and the e2e tests on all versions, then `node e2e/parity/check.mjs update <directory>` with the directory of their results.

It compares the options of each VyOS version that the e2e tests use with what the pages of the app can set.

- **Covered**: a form of the app has a field for the option. An option that was tested also counts, even if its field wasn't found.
- **Tested**: an e2e test has set the option from a page, and a real router of this version accepted it. That doesn't mean that every value works.
- **Left out**: the app doesn't offer it on purpose.
- **No page yet**: only in the Config Tree.
- **Undecided**: no form has a field for it, and nobody has decided what to do about it yet.

Many options repeat in several places: for each type of interface and its VLANs, for each firewall chain, and in each VRF. "Total without places" counts them once, as covered or tested if one of the places is. The folded lists also have one line for them, with a shortened path: `interfaces <v> mtu` stands for the MTU of several types of interfaces. The protocols and services of a VRF are part of Interfaces in the tables, but the folded lists have them under Protocols and Service. The titles of these lists count lines, with the number of places in brackets if it is higher. The tables count each place.

`<v>` stands for a name. In patterns, `*` stands for one word and `**` for everything below.

## Versions

### rolling (2026.12.24-0014-rolling)

| Area | Options | Covered | Tested | Left out | No page yet | Undecided |
| --- | --- | --- | --- | --- | --- | --- |
| Interfaces | 3426 | 1906 | 247 | 0 | 1520 | 0 |
| Protocols | 1602 | 239 | 73 | 1 | 1362 | 0 |
| Load Balancing | 115 | 115 | 36 | 0 | 0 | 0 |
| QoS | 314 | 314 | 46 | 0 | 0 | 0 |
| High Availability | 82 | 82 | 29 | 0 | 0 | 0 |
| Firewall | 1936 | 1892 | 188 | 42 | 2 | 0 |
| NAT | 141 | 141 | 75 | 0 | 0 | 0 |
| VPN | 435 | 435 | 152 | 0 | 0 | 0 |
| Policy | 332 | 248 | 83 | 4 | 80 | 0 |
| PKI | 37 | 37 | 24 | 0 | 0 | 0 |
| Service | 1105 | 1099 | 362 | 6 | 0 | 0 |
| Container | 71 | 71 | 42 | 0 | 0 | 0 |
| System | 365 | 364 | 100 | 1 | 0 | 0 |
| VPP | 108 | 108 | 0 | 0 | 0 | 0 |
| **Total** | 10069 | 7051 | 1457 | 54 | 2964 | 0 |
| **Total without places** | 5328 | 3874 | 1331 | 9 | 1445 | 0 |

### 2026.11

| Area | Options | Covered | Tested | Left out | No page yet | Undecided |
| --- | --- | --- | --- | --- | --- | --- |
| Interfaces | 3418 | 1904 | 247 | 0 | 1514 | 0 |
| Protocols | 1581 | 239 | 73 | 1 | 1341 | 0 |
| Load Balancing | 115 | 115 | 36 | 0 | 0 | 0 |
| QoS | 312 | 312 | 46 | 0 | 0 | 0 |
| High Availability | 82 | 82 | 29 | 0 | 0 | 0 |
| Firewall | 1932 | 1888 | 186 | 42 | 2 | 0 |
| NAT | 141 | 141 | 75 | 0 | 0 | 0 |
| VPN | 428 | 428 | 145 | 0 | 0 | 0 |
| Policy | 332 | 248 | 83 | 4 | 80 | 0 |
| PKI | 37 | 37 | 24 | 0 | 0 | 0 |
| Service | 1051 | 1045 | 317 | 6 | 0 | 0 |
| Container | 71 | 71 | 42 | 0 | 0 | 0 |
| System | 361 | 360 | 97 | 1 | 0 | 0 |
| VPP | 108 | 108 | 0 | 0 | 0 | 0 |
| **Total** | 9969 | 6978 | 1400 | 54 | 2937 | 0 |
| **Total without places** | 5234 | 3801 | 1274 | 9 | 1424 | 0 |

### 2026.03

| Area | Options | Covered | Tested | Left out | No page yet | Undecided |
| --- | --- | --- | --- | --- | --- | --- |
| Interfaces | 3366 | 1898 | 240 | 2 | 1466 | 0 |
| Protocols | 1563 | 231 | 72 | 1 | 1331 | 0 |
| Load Balancing | 110 | 110 | 35 | 0 | 0 | 0 |
| QoS | 319 | 310 | 46 | 0 | 1 | 8 |
| High Availability | 79 | 79 | 28 | 0 | 0 | 0 |
| Firewall | 1817 | 1777 | 180 | 38 | 2 | 0 |
| NAT | 141 | 141 | 75 | 0 | 0 | 0 |
| VPN | 414 | 414 | 141 | 0 | 0 | 0 |
| Policy | 327 | 244 | 83 | 4 | 79 | 0 |
| PKI | 37 | 37 | 24 | 0 | 0 | 0 |
| Service | 967 | 955 | 297 | 6 | 6 | 0 |
| Container | 68 | 68 | 39 | 0 | 0 | 0 |
| System | 308 | 307 | 89 | 1 | 0 | 0 |
| VPP | 107 | 107 | 0 | 0 | 0 | 0 |
| **Total** | 9623 | 6678 | 1349 | 52 | 2885 | 8 |
| **Total without places** | 5042 | 3604 | 1227 | 10 | 1420 | 8 |

### 2026.02

| Area | Options | Covered | Tested | Left out | No page yet | Undecided |
| --- | --- | --- | --- | --- | --- | --- |
| Interfaces | 3301 | 1842 | 240 | 2 | 1457 | 0 |
| Protocols | 1551 | 226 | 72 | 1 | 1324 | 0 |
| Load Balancing | 110 | 110 | 35 | 0 | 0 | 0 |
| QoS | 319 | 310 | 46 | 0 | 1 | 8 |
| High Availability | 79 | 79 | 28 | 0 | 0 | 0 |
| Firewall | 1817 | 1777 | 180 | 38 | 2 | 0 |
| NAT | 141 | 141 | 75 | 0 | 0 | 0 |
| VPN | 404 | 404 | 133 | 0 | 0 | 0 |
| Policy | 327 | 244 | 83 | 4 | 79 | 0 |
| PKI | 37 | 37 | 24 | 0 | 0 | 0 |
| Service | 956 | 944 | 289 | 6 | 6 | 0 |
| Container | 68 | 68 | 39 | 0 | 0 | 0 |
| System | 308 | 307 | 89 | 1 | 0 | 0 |
| VPP | 179 | 0 | 0 | 0 | 179 | 0 |
| **Total** | 9597 | 6489 | 1333 | 52 | 3048 | 8 |
| **Total without places** | 5077 | 3467 | 1211 | 10 | 1592 | 8 |

### 2025.11

| Area | Options | Covered | Tested | Left out | No page yet | Undecided |
| --- | --- | --- | --- | --- | --- | --- |
| Interfaces | 3264 | 1814 | 238 | 2 | 1448 | 0 |
| Protocols | 1540 | 226 | 72 | 1 | 1313 | 0 |
| Load Balancing | 110 | 110 | 35 | 0 | 0 | 0 |
| QoS | 319 | 310 | 46 | 0 | 1 | 8 |
| High Availability | 79 | 79 | 28 | 0 | 0 | 0 |
| Firewall | 1813 | 1773 | 176 | 38 | 2 | 0 |
| NAT | 131 | 131 | 74 | 0 | 0 | 0 |
| VPN | 402 | 402 | 132 | 0 | 0 | 0 |
| Policy | 327 | 244 | 83 | 4 | 79 | 0 |
| PKI | 37 | 37 | 24 | 0 | 0 | 0 |
| Service | 948 | 934 | 284 | 6 | 8 | 0 |
| Container | 64 | 64 | 37 | 0 | 0 | 0 |
| System | 304 | 303 | 89 | 1 | 0 | 0 |
| VPP | 174 | 0 | 0 | 0 | 174 | 0 |
| **Total** | 9512 | 6427 | 1318 | 52 | 3025 | 8 |
| **Total without places** | 5001 | 3405 | 1196 | 10 | 1578 | 8 |

## Used by the app, but missing in a version

**Missing in rolling, 2026.11**: Newer versions call it `snmp trap`, and the page sets that.

- `high-availability vrrp snmp`

**Missing in rolling, 2026.11**: Older versions call it so, newer ones `password`. The page takes the name that the version has.

- `interfaces wireless <v> security wpa passphrase`

**Missing in rolling, 2026.11**: Newer versions have a name and settings for each destination. The page has a form for both.

- `system config-management commit-archive location`

**Missing in 2026.11, 2026.03, 2026.02**: No reason recorded yet: possibly a known problem of the form

- `firewall global-options state-policy offload offload-target`
- `firewall group remote-group <v> interval`
- `interfaces ethernet <v> switchdev`
- `service config-sync exclude-path`
- `service stunnel client <v>`
- `service stunnel client <v> connect address`
- `service stunnel client <v> connect port`
- `service stunnel client <v> listen address`
- `service stunnel client <v> listen port`
- `service stunnel client <v> options authentication`
- `service stunnel client <v> options domain`
- `service stunnel client <v> options host address`
- `service stunnel client <v> options host port`
- `service stunnel client <v> options password`
- `service stunnel client <v> options username`
- `service stunnel client <v> protocol`
- `service stunnel client <v> psk <v>`
- `service stunnel client <v> psk <v> id`
- `service stunnel client <v> psk <v> secret`
- `service stunnel client <v> ssl ca-certificate`
- `service stunnel client <v> ssl certificate`
- `service stunnel log level`
- `service stunnel server <v>`
- `service stunnel server <v> connect address`
- `service stunnel server <v> connect port`
- `service stunnel server <v> listen address`
- `service stunnel server <v> listen port`
- `service stunnel server <v> protocol`
- `service stunnel server <v> psk <v>`
- `service stunnel server <v> psk <v> id`
- `service stunnel server <v> psk <v> secret`
- `service stunnel server <v> ssl ca-certificate`
- `service stunnel server <v> ssl certificate`
- `service suricata address-group <v>`
- `service suricata address-group <v> address`
- `service suricata address-group <v> group`
- `service suricata interface`
- `service suricata log eve filename`
- `service suricata log eve filetype`
- `service suricata log eve type`
- `service suricata port-group <v>`
- `service suricata port-group <v> group`
- `service suricata port-group <v> port`

**Missing in 2026.11, 2026.03, 2026.02, 2025.11**: New in rolling after VyOS 2026.11. The form says that older versions do not have it.

- `firewall global-options geoip source-address`
- `firewall global-options geoip vrf`
- `interfaces openvpn <v> ip-version`
- `qos policy cake <v> ack-filter aggressive`
- `qos policy cake <v> no-split-gso`
- `service dns forwarding minimum-ttl-override`
- `service dns forwarding nothing-below-nxdomain`
- `service dns forwarding ttl-percent`
- `service https api rest authentication oidc audience`
- `service https api rest authentication oidc issuer`
- `service https api rest authentication oidc jwks-url`
- `service https certificates verify-client`
- `service monitoring telegraf prometheus input <v>`
- `service monitoring telegraf prometheus input <v> insecure`
- `service monitoring telegraf prometheus input <v> password`
- `service monitoring telegraf prometheus input <v> url`
- `service monitoring telegraf prometheus input <v> username`
- `system login operator-group <v>`
- `system login operator-group <v> command-policy allow`
- `system login user <v> operator group`
- `system option fips`
- `vpn ipsec options dos-protection block-threshold`
- `vpn ipsec options dos-protection cookie-threshold`
- `vpn ipsec options dos-protection cookie-threshold-per-peer`
- `vpn ipsec options dos-protection half-open-timeout`
- `vpn ipsec options dos-protection init-limit-half-open`
- `vpn ipsec options dos-protection init-limit-job-load`
- `vpn ipsec options threads`

**Missing in 2026.11, 2026.03, 2026.02, 2025.11**: No reason recorded yet: possibly a known problem of the form

- `service https api rest authentication expiration`
- `service https api rest authentication secret-length`

**Missing in 2026.03**: No reason recorded yet: possibly a known problem of the form

- `interfaces vpp loopback <v> mac`

**Missing in 2026.03, 2026.02**: No reason recorded yet: possibly a known problem of the form

- `firewall <v> disable-conntrack` (6 places)
- `firewall <v> rule <v> destination geoip asn` (12 places)
- `firewall <v> rule <v> destination mac-address-mask` (15 places)
- `firewall <v> rule <v> fib lookup` (12 places)
- `firewall <v> rule <v> fib match route-type` (12 places)
- `firewall <v> rule <v> last-used` (17 places)
- `firewall <v> rule <v> source geoip asn` (12 places)
- `firewall <v> rule <v> source mac-address-mask` (15 places)
- `firewall ipv6 forward filter rule <v> destination group remote-group`
- `firewall ipv6 forward filter rule <v> source group remote-group`
- `firewall ipv6 input filter rule <v> destination group remote-group`
- `firewall ipv6 input filter rule <v> source group remote-group`
- `firewall ipv6 name <v> rule <v> destination group remote-group`
- `firewall ipv6 name <v> rule <v> source group remote-group`
- `firewall ipv6 output filter rule <v> destination group remote-group`
- `firewall ipv6 output filter rule <v> source group remote-group`
- `interfaces bridge <v> member interface <v> disable-learning`
- `interfaces ethernet <v> offload rx`
- `interfaces pseudo-ethernet <v> anycast-gateway`
- `interfaces vxlan <v> gbp`
- `policy route <v> rule <v> destination geoip asn`
- `policy route <v> rule <v> source geoip asn`
- `policy route6 <v> rule <v> destination geoip asn`
- `policy route6 <v> rule <v> source geoip asn`
- `service dhcp-server client-class <v> hostname substring value`
- `service dhcp-server client-class <v> hostname value`
- `service dhcp-server client-class <v> option bootfile-name`
- `service dhcp-server client-class <v> option bootfile-server`
- `service dhcp-server client-class <v> option bootfile-size`
- `service dhcp-server client-class <v> option captive-portal`
- `service dhcp-server client-class <v> option capwap-controller`
- `service dhcp-server client-class <v> option client-prefix-length`
- `service dhcp-server client-class <v> option default-router`
- `service dhcp-server client-class <v> option domain-name`
- `service dhcp-server client-class <v> option domain-search`
- `service dhcp-server client-class <v> option interface-mtu`
- `service dhcp-server client-class <v> option ip-forwarding`
- `service dhcp-server client-class <v> option ipv6-only-preferred`
- `service dhcp-server client-class <v> option name-server`
- `service dhcp-server client-class <v> option ntp-server`
- `service dhcp-server client-class <v> option pop-server`
- `service dhcp-server client-class <v> option server-identifier`
- `service dhcp-server client-class <v> option smtp-server`
- `service dhcp-server client-class <v> option static-route <v>`
- `service dhcp-server client-class <v> option static-route <v> next-hop`
- `service dhcp-server client-class <v> option tftp-server-name`
- `service dhcp-server client-class <v> option time-offset`
- `service dhcp-server client-class <v> option time-server`
- `service dhcp-server client-class <v> option time-zone`
- `service dhcp-server client-class <v> option vendor-option ubiquiti unifi-controller`
- `service dhcp-server client-class <v> option wins-server`
- `service dhcp-server client-class <v> option wpad-url`
- `service dhcp-server client-class <v> vendor-class-id substring value`
- `service dhcp-server client-class <v> vendor-class-id value`
- `service ipoe-server idle-timeout`
- `service ipoe-server lease-time`
- `service ipoe-server max-lease-time`
- `service ipoe-server rebind-time`
- `service ipoe-server renew-time`
- `service monitoring telegraf agent collection-jitter`
- `service monitoring telegraf agent debug`
- `service monitoring telegraf agent flush-interval`
- `service monitoring telegraf agent flush-jitter`
- `service monitoring telegraf agent interval`
- `service monitoring telegraf frr-metrics`
- `service monitoring telegraf global-tag <v>`
- `service monitoring telegraf global-tag <v> value`
- `service monitoring telegraf influxdb tls ca-certificate`
- `service monitoring telegraf influxdb tls certificate`
- `service monitoring telegraf influxdb tls insecure`
- `service monitoring telegraf influxdb tls server-name`

**Missing in 2026.03, 2026.02, 2025.11**: New in VyOS 2026.11. The form says that older versions do not have it.

- `container name <v> allow-host-cgroups`
- `container name <v> stop-timeout`
- `container name <v> tmpfs <v> chown`
- `firewall zone <v> default-firewall ipv6-name`
- `firewall zone <v> default-firewall name`
- `high-availability vrrp group <v> health-check timeout`
- `high-availability vrrp sync-group <v> health-check timeout`
- `interfaces openvpn <v> mtu`
- `load-balancing haproxy backend <v> http-server-close`
- `load-balancing haproxy backend <v> ssl checks-only`
- `load-balancing haproxy backend <v> timeout tunnel`
- `load-balancing haproxy timeout tunnel`
- `load-balancing wan only-default-route`
- `protocols static route <v> blackhole disable`
- `protocols static route <v> reject disable`
- `protocols static route6 <v> blackhole disable`
- `protocols static route6 <v> reject disable`
- `protocols static table <v> route <v> blackhole disable`
- `protocols static table <v> route <v> reject disable`
- `protocols static table <v> route6 <v> blackhole disable`
- `protocols static table <v> route6 <v> reject disable`
- `service conntrack-sync purge-timeout`
- `service dhcp-server log-level`
- `service dhcpv6-server log-level`
- `service dhcpv6-server shared-network-name <v> option time-zone`
- `service dhcpv6-server shared-network-name <v> subnet <v> option time-zone`
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option time-zone`
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option time-zone`
- `service dns forwarding options security-status-poll-domain`
- `service dns forwarding recursion-exclude-address`
- `service ipoe-server authentication radius message-authenticator include-access-request`
- `service ipoe-server authentication radius message-authenticator require-access-response`
- `service monitoring prometheus frr-exporter collector bgp accept-filtered-prefixes`
- `service monitoring prometheus frr-exporter collector bgp advertised-prefixes`
- `service monitoring prometheus frr-exporter collector bgp peer-description`
- `service monitoring prometheus frr-exporter collector bgp peer-group`
- `service monitoring prometheus frr-exporter collector bgp peer-hostname`
- `service monitoring prometheus frr-exporter collector bgp peer-type`
- `service monitoring prometheus frr-exporter collector bgp-l2-vpn`
- `service monitoring prometheus frr-exporter collector detailed-routes`
- `service monitoring prometheus frr-exporter collector ospf-instance`
- `service monitoring prometheus frr-exporter collector pim`
- `service monitoring prometheus vpp-exporter port`
- `service monitoring prometheus vpp-exporter stat-group`
- `service monitoring prometheus vpp-exporter vrf`
- `service ntp local-stratum`
- `service ntp ptp port`
- `service ntp server <v> extfield-f323`
- `service ntp server <v> interleave`
- `service ntp server <v> maxpoll`
- `service ntp server <v> minpoll`
- `service ntp server <v> ptp`
- `service ntp source-address`
- `service ntp source-interface`
- `service ntp timestamp interface <v>`
- `service ntp timestamp interface <v> receive-filter`
- `service pppoe-server authentication any-login`
- `service pppoe-server authentication radius message-authenticator include-access-request`
- `service pppoe-server authentication radius message-authenticator require-access-response`
- `service pppoe-server ppp-options ipv6-peer-interface-id-secret`
- `service router-advert interface <v> no-flush-dnssl`
- `service router-advert interface <v> no-flush-name-server`
- `service router-advert interface <v> no-remove-on-exit`
- `system config-management commit-archive vrf`
- `system console device <v> kernel`
- `system frr watchfrr-timeout`
- `system option kdump dump-path`
- `system option kdump memory`
- `system watchdog module`
- `system watchdog reboot-timeout`
- `system watchdog shutdown-timeout`
- `system watchdog timeout`
- `vpn ipsec esp-group <v> proposal <v> esn`
- `vpn ipsec ike-group <v> proposal <v> esn`
- `vpn ipsec site-to-site peer <v> unique`
- `vpn l2tp remote-access authentication radius message-authenticator include-access-request`
- `vpn l2tp remote-access authentication radius message-authenticator require-access-response`
- `vpn l2tp remote-access ppp-options ipv6-peer-interface-id-secret`
- `vpn openconnect script connect`
- `vpn openconnect script disconnect`
- `vpn pptp remote-access authentication radius message-authenticator include-access-request`
- `vpn pptp remote-access authentication radius message-authenticator require-access-response`
- `vpn pptp remote-access ppp-options ipv6-peer-interface-id-secret`
- `vpn sstp authentication radius message-authenticator include-access-request`
- `vpn sstp authentication radius message-authenticator require-access-response`
- `vpn sstp ppp-options ipv6-peer-interface-id-secret`
- `vpp settings resource-allocation memory stats per-node-counters`

**Missing in 2026.03, 2026.02, 2025.11**: Older versions have it under another name, which the page doesn't know. The form says that they don't have it.

- `high-availability vrrp snmp trap`
- `qos policy cake <v> flow-isolation-nat`

**Missing in 2026.03, 2026.02, 2025.11**: Older versions call it `passphrase`. The page takes the name that the version has.

- `interfaces wireless <v> security wpa password`

**Missing in 2026.03, 2026.02, 2025.11**: No reason recorded yet: possibly a known problem of the form

- `qos policy cake <v> flow-isolation`
- `service monitoring zabbix-agent vrf`
- `service ntp server <v> presend`

**Missing in 2026.03, 2026.02, 2025.11**: Older versions only have an address for each destination. The page then shows a form for that.

- `system config-management commit-archive location <v>`
- `system config-management commit-archive location <v> ftp authentication password`
- `system config-management commit-archive location <v> ftp authentication username`
- `system config-management commit-archive location <v> ftp path`
- `system config-management commit-archive location <v> ftp port`
- `system config-management commit-archive location <v> ftp server`
- `system config-management commit-archive location <v> ftps authentication password`
- `system config-management commit-archive location <v> ftps authentication username`
- `system config-management commit-archive location <v> ftps path`
- `system config-management commit-archive location <v> ftps port`
- `system config-management commit-archive location <v> ftps server`
- `system config-management commit-archive location <v> git authentication password`
- `system config-management commit-archive location <v> git authentication username`
- `system config-management commit-archive location <v> git path`
- `system config-management commit-archive location <v> git port`
- `system config-management commit-archive location <v> git server`
- `system config-management commit-archive location <v> git transport`
- `system config-management commit-archive location <v> http authentication password`
- `system config-management commit-archive location <v> http authentication username`
- `system config-management commit-archive location <v> http path`
- `system config-management commit-archive location <v> http port`
- `system config-management commit-archive location <v> http server`
- `system config-management commit-archive location <v> https authentication password`
- `system config-management commit-archive location <v> https authentication username`
- `system config-management commit-archive location <v> https path`
- `system config-management commit-archive location <v> https port`
- `system config-management commit-archive location <v> https server`
- `system config-management commit-archive location <v> scp authentication password`
- `system config-management commit-archive location <v> scp authentication username`
- `system config-management commit-archive location <v> scp path`
- `system config-management commit-archive location <v> scp port`
- `system config-management commit-archive location <v> scp server`
- `system config-management commit-archive location <v> sftp authentication password`
- `system config-management commit-archive location <v> sftp authentication username`
- `system config-management commit-archive location <v> sftp path`
- `system config-management commit-archive location <v> sftp port`
- `system config-management commit-archive location <v> sftp server`
- `system config-management commit-archive location <v> ssh authentication password`
- `system config-management commit-archive location <v> ssh authentication username`
- `system config-management commit-archive location <v> ssh path`
- `system config-management commit-archive location <v> ssh port`
- `system config-management commit-archive location <v> ssh server`
- `system config-management commit-archive location <v> tftp path`
- `system config-management commit-archive location <v> tftp port`
- `system config-management commit-archive location <v> tftp server`

**Missing in 2026.02, 2025.11**: The pages of VPP need VyOS 2026.03 or newer. On older versions they only say so.

- `interfaces vpp bonding <v>`
- `interfaces vpp bonding <v> address`
- `interfaces vpp bonding <v> description`
- `interfaces vpp bonding <v> disable`
- `interfaces vpp bonding <v> hash-policy`
- `interfaces vpp bonding <v> mac`
- `interfaces vpp bonding <v> member interface`
- `interfaces vpp bonding <v> mode`
- `interfaces vpp bonding <v> mtu`
- `interfaces vpp bonding <v> vif <v>`
- `interfaces vpp bonding <v> vif <v> address`
- `interfaces vpp bonding <v> vif <v> description`
- `interfaces vpp bonding <v> vif <v> disable`
- `interfaces vpp bonding <v> vif <v> mtu`
- `interfaces vpp bridge <v>`
- `interfaces vpp bridge <v> description`
- `interfaces vpp bridge <v> member interface <v>`
- `interfaces vpp bridge <v> member interface <v> bvi`
- `interfaces vpp gre <v>`
- `interfaces vpp gre <v> address`
- `interfaces vpp gre <v> description`
- `interfaces vpp gre <v> disable`
- `interfaces vpp gre <v> key`
- `interfaces vpp gre <v> mtu`
- `interfaces vpp gre <v> remote`
- `interfaces vpp gre <v> source-address`
- `interfaces vpp gre <v> tunnel-type`
- `interfaces vpp ipip <v>`
- `interfaces vpp ipip <v> address`
- `interfaces vpp ipip <v> description`
- `interfaces vpp ipip <v> disable`
- `interfaces vpp ipip <v> mtu`
- `interfaces vpp ipip <v> remote`
- `interfaces vpp ipip <v> source-address`
- `interfaces vpp loopback <v>`
- `interfaces vpp loopback <v> address`
- `interfaces vpp loopback <v> description`
- `interfaces vpp loopback <v> disable`
- `interfaces vpp loopback <v> mac`
- `interfaces vpp loopback <v> mtu`
- `interfaces vpp loopback <v> vif <v>`
- `interfaces vpp loopback <v> vif <v> address`
- `interfaces vpp loopback <v> vif <v> description`
- `interfaces vpp loopback <v> vif <v> disable`
- `interfaces vpp loopback <v> vif <v> mtu`
- `interfaces vpp vxlan <v>`
- `interfaces vpp vxlan <v> address`
- `interfaces vpp vxlan <v> description`
- `interfaces vpp vxlan <v> disable`
- `interfaces vpp vxlan <v> mtu`
- `interfaces vpp vxlan <v> remote`
- `interfaces vpp vxlan <v> source-address`
- `interfaces vpp vxlan <v> vni`
- `interfaces vpp xconnect <v>`
- `interfaces vpp xconnect <v> description`
- `interfaces vpp xconnect <v> disable`
- `interfaces vpp xconnect <v> member interface`
- `vpp acl ip tag-name <v> rule <v> tcp-flags is-not-set`
- `vpp acl ip tag-name <v> rule <v> tcp-flags is-set`
- `vpp acl mac interface <v>`
- `vpp acl mac interface <v> tag-name`
- `vpp acl mac tag-name <v>`
- `vpp acl mac tag-name <v> description`
- `vpp acl mac tag-name <v> rule <v>`
- `vpp acl mac tag-name <v> rule <v> action`
- `vpp acl mac tag-name <v> rule <v> description`
- `vpp acl mac tag-name <v> rule <v> mac-address`
- `vpp acl mac tag-name <v> rule <v> mac-mask`
- `vpp acl mac tag-name <v> rule <v> prefix`
- `vpp nat cgnat exclude rule <v>`
- `vpp nat cgnat exclude rule <v> description`
- `vpp nat cgnat exclude rule <v> local-address`
- `vpp nat cgnat exclude rule <v> local-port`
- `vpp nat cgnat exclude rule <v> protocol`
- `vpp nat nat44 address-pool translation address`
- `vpp nat nat44 address-pool translation interface`
- `vpp nat nat44 address-pool twice-nat address`
- `vpp nat nat44 address-pool twice-nat interface`
- `vpp nat nat44 exclude rule <v>`
- `vpp nat nat44 exclude rule <v> description`
- `vpp nat nat44 exclude rule <v> external-interface`
- `vpp nat nat44 exclude rule <v> local-address`
- `vpp nat nat44 exclude rule <v> local-port`
- `vpp nat nat44 exclude rule <v> protocol`
- `vpp nat nat44 interface inside`
- `vpp nat nat44 interface outside`
- `vpp nat nat44 session-limit`
- `vpp nat nat44 static rule <v>`
- `vpp nat nat44 static rule <v> description`
- `vpp nat nat44 static rule <v> external address`
- `vpp nat nat44 static rule <v> external port`
- `vpp nat nat44 static rule <v> local address`
- `vpp nat nat44 static rule <v> local port`
- `vpp nat nat44 static rule <v> options out-to-in-only`
- `vpp nat nat44 static rule <v> options self-twice-nat`
- `vpp nat nat44 static rule <v> options twice-nat`
- `vpp nat nat44 static rule <v> options twice-nat-address`
- `vpp nat nat44 static rule <v> protocol`
- `vpp nat nat44 timeout icmp`
- `vpp nat nat44 timeout tcp-established`
- `vpp nat nat44 timeout tcp-transitory`
- `vpp nat nat44 timeout udp`
- `vpp settings allow-unsupported-nics`
- `vpp settings ignore-kernel-routes`
- `vpp settings interface <v> num-rx-desc`
- `vpp settings interface <v> num-rx-queues`
- `vpp settings interface <v> num-tx-desc`
- `vpp settings interface <v> num-tx-queues`
- `vpp settings interface-rx-mode`
- `vpp settings ipsec-acceleration`
- `vpp settings logging default-level`
- `vpp settings poll-sleep-usec`
- `vpp settings resource-allocation buffers buffers-per-numa`
- `vpp settings resource-allocation buffers data-size`
- `vpp settings resource-allocation buffers page-size`
- `vpp settings resource-allocation cpu-cores`
- `vpp settings resource-allocation ipv6 hash-buckets`
- `vpp settings resource-allocation ipv6 heap-size`
- `vpp settings resource-allocation mac-limit`
- `vpp settings resource-allocation memory main-heap-page-size`
- `vpp settings resource-allocation memory main-heap-size`
- `vpp settings resource-allocation memory physmem-max-size`
- `vpp settings resource-allocation memory stats page-size`
- `vpp settings resource-allocation memory stats size`

**Missing in 2026.02, 2025.11**: New in VyOS 2026.03. The form says that older versions do not have it.

- `protocols ospf interface <v> authentication null`
- `protocols static route <v> interface <v> segments`
- `protocols static route <v> next-hop <v> segments`
- `protocols static table <v> route <v> interface <v> segments`
- `protocols static table <v> route <v> next-hop <v> segments`
- `service dns forwarding zone-cache <v>`
- `service dns forwarding zone-cache <v> options dnssec`
- `service dns forwarding zone-cache <v> options max-zone-size`
- `service dns forwarding zone-cache <v> options refresh interval`
- `service dns forwarding zone-cache <v> options refresh on-reload`
- `service dns forwarding zone-cache <v> options retry-interval`
- `service dns forwarding zone-cache <v> options timeout`
- `service dns forwarding zone-cache <v> options zonemd`
- `service dns forwarding zone-cache <v> source axfr`
- `service dns forwarding zone-cache <v> source url`
- `service router-advert interface <v> prefix <v> base-interface`
- `vpn ipsec authentication ppk <v>`
- `vpn ipsec authentication ppk <v> id`
- `vpn ipsec authentication ppk <v> secret`
- `vpn ipsec authentication ppk <v> secret-type`
- `vpn ipsec remote-access connection <v> authentication ppk id`
- `vpn ipsec remote-access connection <v> authentication ppk required`
- `vpn ipsec remote-access connection <v> childless`
- `vpn ipsec site-to-site peer <v> authentication ppk id`
- `vpn ipsec site-to-site peer <v> authentication ppk required`
- `vpn ipsec site-to-site peer <v> childless`

**Missing in 2025.11**: New in VyOS 2026.02. The form says that older versions do not have it.

- `container name <v> health-check command`
- `container name <v> health-check interval`
- `container name <v> health-check retry`
- `container name <v> health-check timeout`
- `firewall global-options geoip maxmind-account-id`
- `firewall global-options geoip maxmind-license-key`
- `firewall global-options geoip maxmind-lite`
- `firewall global-options geoip provider`
- `interfaces ethernet <v> interrupt-coalescing adaptive-rx`
- `interfaces ethernet <v> interrupt-coalescing adaptive-tx`
- `interfaces ethernet <v> interrupt-coalescing cqe-mode-rx`
- `interfaces ethernet <v> interrupt-coalescing cqe-mode-tx`
- `interfaces ethernet <v> interrupt-coalescing pkt-rate-high`
- `interfaces ethernet <v> interrupt-coalescing pkt-rate-low`
- `interfaces ethernet <v> interrupt-coalescing rx-frame-high`
- `interfaces ethernet <v> interrupt-coalescing rx-frame-low`
- `interfaces ethernet <v> interrupt-coalescing rx-frames`
- `interfaces ethernet <v> interrupt-coalescing rx-frames-irq`
- `interfaces ethernet <v> interrupt-coalescing rx-usecs`
- `interfaces ethernet <v> interrupt-coalescing rx-usecs-high`
- `interfaces ethernet <v> interrupt-coalescing rx-usecs-irq`
- `interfaces ethernet <v> interrupt-coalescing rx-usecs-low`
- `interfaces ethernet <v> interrupt-coalescing sample-interval`
- `interfaces ethernet <v> interrupt-coalescing stats-block-usecs`
- `interfaces ethernet <v> interrupt-coalescing tx-aggr-max-bytes`
- `interfaces ethernet <v> interrupt-coalescing tx-aggr-max-frames`
- `interfaces ethernet <v> interrupt-coalescing tx-aggr-time-usecs`
- `interfaces ethernet <v> interrupt-coalescing tx-frame-high`
- `interfaces ethernet <v> interrupt-coalescing tx-frame-low`
- `interfaces ethernet <v> interrupt-coalescing tx-frames`
- `interfaces ethernet <v> interrupt-coalescing tx-frames-irq`
- `interfaces ethernet <v> interrupt-coalescing tx-usecs`
- `interfaces ethernet <v> interrupt-coalescing tx-usecs-high`
- `interfaces ethernet <v> interrupt-coalescing tx-usecs-irq`
- `interfaces ethernet <v> interrupt-coalescing tx-usecs-low`
- `interfaces openvpn <v> encryption data-ciphers-fallback`
- `nat66 destination rule <v> source group address-group`
- `nat66 destination rule <v> source group domain-group`
- `nat66 destination rule <v> source group mac-group`
- `nat66 destination rule <v> source group network-group`
- `nat66 destination rule <v> source group port-group`
- `nat66 source rule <v> source group address-group`
- `nat66 source rule <v> source group domain-group`
- `nat66 source rule <v> source group mac-group`
- `nat66 source rule <v> source group network-group`
- `nat66 source rule <v> source group port-group`
- `service router-advert interface <v> captive-portal`
- `service ssh fido pin-required`
- `service ssh fido touch-required`
- `system syslog remote <v> tls auth-mode`
- `system syslog remote <v> tls ca-certificate`
- `system syslog remote <v> tls certificate`
- `system syslog remote <v> tls permitted-peer`
- `vpn ipsec remote-access connection <v> authentication always-send-cert`
- `vpn openconnect authentication mode certificate user-identifier-field`

**Missing in 2025.11**: The form says that VyOS 2025.11 does not have it.

- `firewall <v> disable-conntrack` (6 places)
- `firewall <v> rule <v> destination geoip asn` (12 places)
- `firewall <v> rule <v> destination mac-address-mask` (15 places)
- `firewall <v> rule <v> fib lookup` (12 places)
- `firewall <v> rule <v> fib match route-type` (12 places)
- `firewall <v> rule <v> last-used` (17 places)
- `firewall <v> rule <v> source geoip asn` (12 places)
- `firewall <v> rule <v> source mac-address-mask` (15 places)
- `firewall global-options state-policy offload offload-target`
- `firewall group remote-group <v> interval`
- `firewall ipv6 forward filter rule <v> destination group remote-group`
- `firewall ipv6 forward filter rule <v> source group remote-group`
- `firewall ipv6 input filter rule <v> destination group remote-group`
- `firewall ipv6 input filter rule <v> source group remote-group`
- `firewall ipv6 name <v> rule <v> destination group remote-group`
- `firewall ipv6 name <v> rule <v> source group remote-group`
- `firewall ipv6 output filter rule <v> destination group remote-group`
- `firewall ipv6 output filter rule <v> source group remote-group`
- `interfaces bridge <v> member interface <v> disable-learning`
- `interfaces ethernet <v> offload rx`
- `interfaces ethernet <v> switchdev`
- `interfaces pseudo-ethernet <v> anycast-gateway`
- `interfaces vxlan <v> gbp`
- `policy route <v> rule <v> destination geoip asn`
- `policy route <v> rule <v> source geoip asn`
- `policy route6 <v> rule <v> destination geoip asn`
- `policy route6 <v> rule <v> source geoip asn`
- `service config-sync exclude-path`
- `service ipoe-server idle-timeout`
- `service ipoe-server lease-time`
- `service ipoe-server max-lease-time`
- `service ipoe-server rebind-time`
- `service ipoe-server renew-time`
- `service monitoring telegraf agent collection-jitter`
- `service monitoring telegraf agent debug`
- `service monitoring telegraf agent flush-interval`
- `service monitoring telegraf agent flush-jitter`
- `service monitoring telegraf agent interval`
- `service monitoring telegraf frr-metrics`
- `service monitoring telegraf global-tag <v>`
- `service monitoring telegraf global-tag <v> value`
- `service monitoring telegraf influxdb tls ca-certificate`
- `service monitoring telegraf influxdb tls certificate`
- `service monitoring telegraf influxdb tls insecure`
- `service monitoring telegraf influxdb tls server-name`
- `service stunnel client <v>`
- `service stunnel client <v> connect address`
- `service stunnel client <v> connect port`
- `service stunnel client <v> listen address`
- `service stunnel client <v> listen port`
- `service stunnel client <v> options authentication`
- `service stunnel client <v> options domain`
- `service stunnel client <v> options host address`
- `service stunnel client <v> options host port`
- `service stunnel client <v> options password`
- `service stunnel client <v> options username`
- `service stunnel client <v> protocol`
- `service stunnel client <v> psk <v>`
- `service stunnel client <v> psk <v> id`
- `service stunnel client <v> psk <v> secret`
- `service stunnel client <v> ssl ca-certificate`
- `service stunnel client <v> ssl certificate`
- `service stunnel log level`
- `service stunnel server <v>`
- `service stunnel server <v> connect address`
- `service stunnel server <v> connect port`
- `service stunnel server <v> listen address`
- `service stunnel server <v> listen port`
- `service stunnel server <v> protocol`
- `service stunnel server <v> psk <v>`
- `service stunnel server <v> psk <v> id`
- `service stunnel server <v> psk <v> secret`
- `service stunnel server <v> ssl ca-certificate`
- `service stunnel server <v> ssl certificate`
- `service suricata address-group <v>`
- `service suricata address-group <v> address`
- `service suricata address-group <v> group`
- `service suricata interface`
- `service suricata log eve filename`
- `service suricata log eve filetype`
- `service suricata log eve type`
- `service suricata port-group <v>`
- `service suricata port-group <v> group`
- `service suricata port-group <v> port`

**Missing in 2025.11**: The page says that older versions have no client classes.

- `service dhcp-server client-class <v>`
- `service dhcp-server client-class <v> disable`
- `service dhcp-server client-class <v> hostname substring value`
- `service dhcp-server client-class <v> hostname value`
- `service dhcp-server client-class <v> option bootfile-name`
- `service dhcp-server client-class <v> option bootfile-server`
- `service dhcp-server client-class <v> option bootfile-size`
- `service dhcp-server client-class <v> option captive-portal`
- `service dhcp-server client-class <v> option capwap-controller`
- `service dhcp-server client-class <v> option client-prefix-length`
- `service dhcp-server client-class <v> option default-router`
- `service dhcp-server client-class <v> option domain-name`
- `service dhcp-server client-class <v> option domain-search`
- `service dhcp-server client-class <v> option interface-mtu`
- `service dhcp-server client-class <v> option ip-forwarding`
- `service dhcp-server client-class <v> option ipv6-only-preferred`
- `service dhcp-server client-class <v> option name-server`
- `service dhcp-server client-class <v> option ntp-server`
- `service dhcp-server client-class <v> option pop-server`
- `service dhcp-server client-class <v> option server-identifier`
- `service dhcp-server client-class <v> option smtp-server`
- `service dhcp-server client-class <v> option static-route <v>`
- `service dhcp-server client-class <v> option static-route <v> next-hop`
- `service dhcp-server client-class <v> option tftp-server-name`
- `service dhcp-server client-class <v> option time-offset`
- `service dhcp-server client-class <v> option time-server`
- `service dhcp-server client-class <v> option time-zone`
- `service dhcp-server client-class <v> option vendor-option ubiquiti unifi-controller`
- `service dhcp-server client-class <v> option wins-server`
- `service dhcp-server client-class <v> option wpad-url`
- `service dhcp-server client-class <v> relay-agent-information circuit-id`
- `service dhcp-server client-class <v> relay-agent-information remote-id`
- `service dhcp-server client-class <v> vendor-class-id substring value`
- `service dhcp-server client-class <v> vendor-class-id value`

**Missing in 2025.11**: The form only shows the field if the router has client classes.

- `service dhcp-server shared-network-name <v> subnet <v> client-class`
- `service dhcp-server shared-network-name <v> subnet <v> range <v> client-class`

**Missing in 2025.11**: Older versions have it under another name, which the page doesn't know. The form says that they don't have it.

- `service ssh cipher`

**Missing in 2025.11**: The pages of VPP need VyOS 2026.03 or newer. On older versions they only say so.

- `vpp ipfix active-timeout`
- `vpp ipfix collector <v>`
- `vpp ipfix collector <v> path-mtu`
- `vpp ipfix collector <v> port`
- `vpp ipfix collector <v> source-address`
- `vpp ipfix collector <v> template-interval`
- `vpp ipfix collector <v> udp-checksum`
- `vpp ipfix flowprobe-record`
- `vpp ipfix inactive-timeout`
- `vpp ipfix interface <v>`
- `vpp ipfix interface <v> direction`
- `vpp ipfix interface <v> flow-variant`

## Differences between versions

Each version is compared with the next older one. A renamed option is listed as removed and new.

<details>

<summary>2026.11 to rolling: 94 new (100 places), 0 removed, 12 changed defaults</summary>

**Interfaces**

New:

- `interfaces ethernet <v> switchdev`: covered
- `interfaces openvpn <v> ip-version`: covered

**Protocols**

New:

- `protocols bgp address-family ipv6-unicast redistribute table <v>` (2 places): not covered
- `protocols bgp address-family ipv6-unicast redistribute table <v> metric` (2 places): not covered
- `protocols bgp address-family ipv6-unicast redistribute table <v> route-map` (2 places): not covered
- `protocols bgp bmp target <v> source-interface` (2 places): not covered
- `protocols bgp neighbor <v> address-family link-state` (2 places): not covered
- `protocols bgp peer-group <v> address-family link-state` (2 places): not covered
- `protocols segment-routing traffic-engineering database-import-protocol isis`: not covered
- `protocols segment-routing traffic-engineering database-import-protocol ospf`: not covered
- `protocols segment-routing traffic-engineering segment-list <v>`: not covered
- `protocols segment-routing traffic-engineering segment-list <v> index <v>`: not covered
- `protocols segment-routing traffic-engineering segment-list <v> index <v> mpls label`: not covered
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai adjacency ipv4 destination-identifier`: not covered
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai adjacency ipv4 source-identifier`: not covered
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai adjacency ipv6 destination-identifier`: not covered
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai adjacency ipv6 source-identifier`: not covered
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv4 prefix-identifier <v>`: not covered
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv4 prefix-identifier <v> algorithm spf`: not covered
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv4 prefix-identifier <v> algorithm strict-spf`: not covered
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv6 prefix-identifier <v>`: not covered
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv6 prefix-identifier <v> algorithm spf`: not covered
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv6 prefix-identifier <v> algorithm strict-spf`: not covered

**QoS**

New:

- `qos policy cake <v> ack-filter aggressive`: covered
- `qos policy cake <v> no-split-gso`: covered

Changed defaults:

| Option | Before | After | App |
| --- | --- | --- | --- |
| `qos policy shaper-hfsc <v> class <v> linkshare m1` | `0bit` | none | covered |
| `qos policy shaper-hfsc <v> class <v> linkshare m2` | `100%` | none | covered |
| `qos policy shaper-hfsc <v> class <v> realtime m1` | `0bit` | none | covered |
| `qos policy shaper-hfsc <v> class <v> realtime m2` | `100%` | none | covered |
| `qos policy shaper-hfsc <v> class <v> upperlimit m1` | `0bit` | none | covered |
| `qos policy shaper-hfsc <v> class <v> upperlimit m2` | `100%` | none | covered |
| `qos policy shaper-hfsc <v> default linkshare m1` | `0bit` | none | covered |
| `qos policy shaper-hfsc <v> default linkshare m2` | `100%` | none | covered |
| `qos policy shaper-hfsc <v> default realtime m1` | `0bit` | none | covered |
| `qos policy shaper-hfsc <v> default realtime m2` | `100%` | none | covered |
| `qos policy shaper-hfsc <v> default upperlimit m1` | `0bit` | none | covered |
| `qos policy shaper-hfsc <v> default upperlimit m2` | `100%` | none | covered |

**Firewall**

New:

- `firewall global-options geoip source-address`: covered
- `firewall global-options geoip vrf`: covered
- `firewall global-options state-policy offload offload-target`: covered
- `firewall group remote-group <v> interval`: covered

**VPN**

New:

- `vpn ipsec options dos-protection block-threshold`: covered
- `vpn ipsec options dos-protection cookie-threshold`: covered
- `vpn ipsec options dos-protection cookie-threshold-per-peer`: covered
- `vpn ipsec options dos-protection half-open-timeout`: covered
- `vpn ipsec options dos-protection init-limit-half-open`: covered
- `vpn ipsec options dos-protection init-limit-job-load`: covered
- `vpn ipsec options threads`: covered

**Service**

New:

- `service config-sync exclude-path`: covered
- `service dns forwarding minimum-ttl-override`: covered
- `service dns forwarding nothing-below-nxdomain`: covered
- `service dns forwarding ttl-percent`: covered
- `service https api rest authentication expiration`: covered
- `service https api rest authentication oidc audience`: covered
- `service https api rest authentication oidc issuer`: covered
- `service https api rest authentication oidc jwks-url`: covered
- `service https api rest authentication secret-length`: covered
- `service https certificates verify-client`: covered
- `service monitoring telegraf prometheus input <v>`: covered
- `service monitoring telegraf prometheus input <v> insecure`: covered
- `service monitoring telegraf prometheus input <v> password`: covered
- `service monitoring telegraf prometheus input <v> url`: covered
- `service monitoring telegraf prometheus input <v> username`: covered
- `service stunnel client <v>`: covered
- `service stunnel client <v> connect address`: covered
- `service stunnel client <v> connect port`: covered
- `service stunnel client <v> listen address`: covered
- `service stunnel client <v> listen port`: covered
- `service stunnel client <v> options authentication`: covered
- `service stunnel client <v> options domain`: covered
- `service stunnel client <v> options host address`: covered
- `service stunnel client <v> options host port`: covered
- `service stunnel client <v> options password`: covered
- `service stunnel client <v> options username`: covered
- `service stunnel client <v> protocol`: covered
- `service stunnel client <v> psk <v>`: covered
- `service stunnel client <v> psk <v> id`: covered
- `service stunnel client <v> psk <v> secret`: covered
- `service stunnel client <v> ssl ca-certificate`: covered
- `service stunnel client <v> ssl certificate`: covered
- `service stunnel log level`: covered
- `service stunnel server <v>`: covered
- `service stunnel server <v> connect address`: covered
- `service stunnel server <v> connect port`: covered
- `service stunnel server <v> listen address`: covered
- `service stunnel server <v> listen port`: covered
- `service stunnel server <v> protocol`: covered
- `service stunnel server <v> psk <v>`: covered
- `service stunnel server <v> psk <v> id`: covered
- `service stunnel server <v> psk <v> secret`: covered
- `service stunnel server <v> ssl ca-certificate`: covered
- `service stunnel server <v> ssl certificate`: covered
- `service suricata address-group <v>`: covered
- `service suricata address-group <v> address`: covered
- `service suricata address-group <v> group`: covered
- `service suricata interface`: covered
- `service suricata log eve filename`: covered
- `service suricata log eve filetype`: covered
- `service suricata log eve type`: covered
- `service suricata port-group <v>`: covered
- `service suricata port-group <v> group`: covered
- `service suricata port-group <v> port`: covered

**System**

New:

- `system login operator-group <v>`: covered
- `system login operator-group <v> command-policy allow`: covered
- `system login user <v> operator group`: covered
- `system option fips`: covered

</details>

<details>

<summary>2026.03 to 2026.11: 223 new (370 places), 21 removed (24 places), 26 changed defaults (35 places)</summary>

**Interfaces**

New:

- `interfaces bridge <v> member interface <v> disable-learning`: covered
- `interfaces ethernet <v> offload rx`: covered
- `interfaces openvpn <v> mtu`: covered
- `interfaces pseudo-ethernet <v> anycast-gateway`: covered
- `interfaces vpp loopback <v> mac`: covered
- `interfaces vxlan <v> gbp`: covered
- `interfaces wireless <v> security wpa password`: covered

Removed:

- `interfaces <v> hw-id` (2 places): not covered
- `interfaces wireless <v> security wpa passphrase`: covered

Changed defaults:

| Option | Before | After | App |
| --- | --- | --- | --- |
| `interfaces vpp bonding <v> mtu` | none | `1500` | covered |
| `interfaces vpp gre <v> mtu` | none | `1476` | covered |
| `interfaces vpp ipip <v> mtu` | none | `1476` | covered |
| `interfaces vpp vxlan <v> mtu` | none | `1450` | covered |
| `interfaces vxlan <v> parameters ip ttl` | `16` | `64` | covered |

**Protocols**

New:

- `protocols bgp address-family ipv6-unicast route-map vrf import` (2 places): not covered
- `protocols bgp interface <v> mpls l3vpn-multi-domain-switching` (2 places): not covered
- `protocols bgp neighbor <v> bfd strict hold-time` (2 places): not covered
- `protocols bgp parameters as-notation` (2 places): not covered
- `protocols bgp parameters input-queue-limit`: not covered
- `protocols bgp parameters output-queue-limit`: not covered
- `protocols bgp parameters update-delay establish-wait` (2 places): not covered
- `protocols bgp parameters update-delay max-delay` (2 places): not covered
- `protocols bgp peer-group <v> bfd strict hold-time` (2 places): not covered
- `protocols isis distribute link-state` (2 places): not covered
- `protocols ospf compatible rfc1583` (2 places): not covered
- `protocols ospf compatible rfc7474` (2 places): not covered
- `protocols static route <v> blackhole disable` (2 places): covered in 1
- `protocols static route <v> reject disable` (2 places): covered in 1
- `protocols static route6 <v> blackhole disable` (2 places): covered in 1
- `protocols static route6 <v> reject disable` (2 places): covered in 1
- `protocols static table <v> route <v> blackhole disable`: covered
- `protocols static table <v> route <v> reject disable`: covered
- `protocols static table <v> route6 <v> blackhole disable`: covered
- `protocols static table <v> route6 <v> reject disable`: covered

Removed:

- `protocols ospf parameters opaque-lsa` (2 places): not covered
- `protocols ospf parameters rfc1583-compatibility` (2 places): not covered

Changed defaults:

| Option | Before | After | App |
| --- | --- | --- | --- |
| `protocols bgp parameters default local-pref` (2 places) | none | `100` | not covered |
| `protocols static mroute <v> interface <v> distance` | none | `1` | not covered |
| `protocols static mroute <v> next-hop <v> distance` | none | `1` | not covered |
| `protocols static route <v> blackhole distance` (2 places) | none | `1` | covered in 1 |
| `protocols static route <v> interface <v> distance` (2 places) | none | `1` | covered in 1 |
| `protocols static route <v> next-hop <v> distance` (2 places) | none | `1` | covered in 1 |
| `protocols static route <v> reject distance` (2 places) | none | `1` | covered in 1 |
| `protocols static route6 <v> blackhole distance` (2 places) | none | `1` | covered in 1 |
| `protocols static route6 <v> interface <v> distance` (2 places) | none | `1` | covered in 1 |
| `protocols static route6 <v> next-hop <v> distance` (2 places) | none | `1` | covered in 1 |
| `protocols static route6 <v> reject distance` (2 places) | none | `1` | covered in 1 |
| `protocols static table <v> route <v> blackhole distance` | none | `1` | covered |
| `protocols static table <v> route <v> interface <v> distance` | none | `1` | covered |
| `protocols static table <v> route <v> next-hop <v> distance` | none | `1` | covered |
| `protocols static table <v> route <v> reject distance` | none | `1` | covered |
| `protocols static table <v> route6 <v> blackhole distance` | none | `1` | covered |
| `protocols static table <v> route6 <v> interface <v> distance` | none | `1` | covered |
| `protocols static table <v> route6 <v> next-hop <v> distance` | none | `1` | covered |
| `protocols static table <v> route6 <v> reject distance` | none | `1` | covered |

**Load Balancing**

New:

- `load-balancing haproxy backend <v> http-server-close`: covered
- `load-balancing haproxy backend <v> ssl checks-only`: covered
- `load-balancing haproxy backend <v> timeout tunnel`: covered
- `load-balancing haproxy timeout tunnel`: covered
- `load-balancing wan only-default-route`: covered

**QoS**

New:

- `qos policy cake <v> flow-isolation`: covered
- `qos policy cake <v> flow-isolation-nat`: covered

Removed:

- `qos policy cake <v> flow-isolation blind`: not covered
- `qos policy cake <v> flow-isolation dst-host`: not covered
- `qos policy cake <v> flow-isolation dual-dst-host`: not covered
- `qos policy cake <v> flow-isolation dual-src-host`: not covered
- `qos policy cake <v> flow-isolation flow`: not covered
- `qos policy cake <v> flow-isolation host`: not covered
- `qos policy cake <v> flow-isolation nat`: not covered
- `qos policy cake <v> flow-isolation src-host`: not covered
- `qos policy cake <v> flow-isolation triple-isolate`: not covered

**High Availability**

New:

- `high-availability vrrp group <v> health-check timeout`: covered
- `high-availability vrrp snmp trap`: covered
- `high-availability vrrp sync-group <v> health-check timeout`: covered
- `service conntrack-sync purge-timeout`: covered

Removed:

- `high-availability vrrp snmp`: covered

**Firewall**

New:

- `firewall <v> disable-conntrack` (6 places): covered
- `firewall <v> rule <v> destination geoip asn` (12 places): covered
- `firewall <v> rule <v> destination mac-address-mask` (17 places): covered in 15
- `firewall <v> rule <v> fib lookup` (12 places): covered
- `firewall <v> rule <v> fib match route-type` (12 places): covered
- `firewall <v> rule <v> last-used` (17 places): covered
- `firewall <v> rule <v> source geoip asn` (12 places): covered
- `firewall <v> rule <v> source mac-address-mask` (17 places): covered in 15
- `firewall ipv6 forward filter rule <v> destination group remote-group`: covered
- `firewall ipv6 forward filter rule <v> source group remote-group`: covered
- `firewall ipv6 input filter rule <v> destination group remote-group`: covered
- `firewall ipv6 input filter rule <v> source group remote-group`: covered
- `firewall ipv6 name <v> rule <v> destination group remote-group`: covered
- `firewall ipv6 name <v> rule <v> source group remote-group`: covered
- `firewall ipv6 output filter rule <v> destination group remote-group`: covered
- `firewall ipv6 output filter rule <v> source group remote-group`: covered
- `firewall zone <v> default-firewall ipv6-name`: covered
- `firewall zone <v> default-firewall name`: covered

**VPN**

New:

- `vpn ipsec esp-group <v> proposal <v> esn`: covered
- `vpn ipsec ike-group <v> proposal <v> esn`: covered
- `vpn ipsec site-to-site peer <v> unique`: covered
- `vpn l2tp remote-access authentication radius message-authenticator include-access-request`: covered
- `vpn l2tp remote-access authentication radius message-authenticator require-access-response`: covered
- `vpn l2tp remote-access ppp-options ipv6-peer-interface-id-secret`: covered
- `vpn openconnect script connect`: covered
- `vpn openconnect script disconnect`: covered
- `vpn pptp remote-access authentication radius message-authenticator include-access-request`: covered
- `vpn pptp remote-access authentication radius message-authenticator require-access-response`: covered
- `vpn pptp remote-access ppp-options ipv6-peer-interface-id-secret`: covered
- `vpn sstp authentication radius message-authenticator include-access-request`: covered
- `vpn sstp authentication radius message-authenticator require-access-response`: covered
- `vpn sstp ppp-options ipv6-peer-interface-id-secret`: covered

Changed defaults:

| Option | Before | After | App |
| --- | --- | --- | --- |
| `vpn ipsec log level` | `0` | `1` | covered |
| `vpn ipsec site-to-site peer <v> connection-type` | none | `initiate` | covered |

**Policy**

New:

- `policy route <v> rule <v> destination geoip asn`: covered
- `policy route <v> rule <v> source geoip asn`: covered
- `policy route-map <v> rule <v> match source-peer`: not covered
- `policy route6 <v> rule <v> destination geoip asn`: covered
- `policy route6 <v> rule <v> source geoip asn`: covered

**Service**

New:

- `service dhcp-server client-class <v> hostname substring value` (2 places): covered in 1
- `service dhcp-server client-class <v> hostname value` (2 places): covered in 1
- `service dhcp-server client-class <v> option bootfile-name` (2 places): covered in 1
- `service dhcp-server client-class <v> option bootfile-server` (2 places): covered in 1
- `service dhcp-server client-class <v> option bootfile-size` (2 places): covered in 1
- `service dhcp-server client-class <v> option captive-portal` (2 places): covered in 1
- `service dhcp-server client-class <v> option capwap-controller` (2 places): covered in 1
- `service dhcp-server client-class <v> option client-prefix-length` (2 places): covered in 1
- `service dhcp-server client-class <v> option default-router` (2 places): covered in 1
- `service dhcp-server client-class <v> option domain-name` (2 places): covered in 1
- `service dhcp-server client-class <v> option domain-search` (2 places): covered in 1
- `service dhcp-server client-class <v> option interface-mtu` (2 places): covered in 1
- `service dhcp-server client-class <v> option ip-forwarding` (2 places): covered in 1
- `service dhcp-server client-class <v> option ipv6-only-preferred` (2 places): covered in 1
- `service dhcp-server client-class <v> option name-server` (2 places): covered in 1
- `service dhcp-server client-class <v> option ntp-server` (2 places): covered in 1
- `service dhcp-server client-class <v> option pop-server` (2 places): covered in 1
- `service dhcp-server client-class <v> option server-identifier` (2 places): covered in 1
- `service dhcp-server client-class <v> option smtp-server` (2 places): covered in 1
- `service dhcp-server client-class <v> option static-route <v>` (2 places): covered in 1
- `service dhcp-server client-class <v> option static-route <v> next-hop` (2 places): covered in 1
- `service dhcp-server client-class <v> option tftp-server-name` (2 places): covered in 1
- `service dhcp-server client-class <v> option time-offset` (2 places): covered in 1
- `service dhcp-server client-class <v> option time-server` (2 places): covered in 1
- `service dhcp-server client-class <v> option time-zone` (2 places): covered in 1
- `service dhcp-server client-class <v> option vendor-option ubiquiti unifi-controller` (2 places): covered in 1
- `service dhcp-server client-class <v> option wins-server` (2 places): covered in 1
- `service dhcp-server client-class <v> option wpad-url` (2 places): covered in 1
- `service dhcp-server client-class <v> vendor-class-id substring value` (2 places): covered in 1
- `service dhcp-server client-class <v> vendor-class-id value` (2 places): covered in 1
- `service dhcp-server log-level` (2 places): covered in 1
- `service dhcpv6-server log-level` (2 places): covered in 1
- `service dhcpv6-server shared-network-name <v> option time-zone` (2 places): covered in 1
- `service dhcpv6-server shared-network-name <v> subnet <v> option time-zone` (2 places): covered in 1
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option time-zone` (2 places): covered in 1
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option time-zone` (2 places): covered in 1
- `service dns forwarding options security-status-poll-domain`: covered
- `service dns forwarding recursion-exclude-address`: covered
- `service ipoe-server authentication radius message-authenticator include-access-request`: covered
- `service ipoe-server authentication radius message-authenticator require-access-response`: covered
- `service ipoe-server idle-timeout`: covered
- `service ipoe-server lease-time`: covered
- `service ipoe-server max-lease-time`: covered
- `service ipoe-server rebind-time`: covered
- `service ipoe-server renew-time`: covered
- `service monitoring prometheus frr-exporter collector bgp accept-filtered-prefixes`: covered
- `service monitoring prometheus frr-exporter collector bgp advertised-prefixes`: covered
- `service monitoring prometheus frr-exporter collector bgp peer-description`: covered
- `service monitoring prometheus frr-exporter collector bgp peer-group`: covered
- `service monitoring prometheus frr-exporter collector bgp peer-hostname`: covered
- `service monitoring prometheus frr-exporter collector bgp peer-type`: covered
- `service monitoring prometheus frr-exporter collector bgp-l2-vpn`: covered
- `service monitoring prometheus frr-exporter collector detailed-routes`: covered
- `service monitoring prometheus frr-exporter collector ospf-instance`: covered
- `service monitoring prometheus frr-exporter collector pim`: covered
- `service monitoring prometheus vpp-exporter port`: covered
- `service monitoring prometheus vpp-exporter stat-group`: covered
- `service monitoring prometheus vpp-exporter vrf`: covered
- `service monitoring telegraf agent collection-jitter`: covered
- `service monitoring telegraf agent debug`: covered
- `service monitoring telegraf agent flush-interval`: covered
- `service monitoring telegraf agent flush-jitter`: covered
- `service monitoring telegraf agent interval`: covered
- `service monitoring telegraf frr-metrics`: covered
- `service monitoring telegraf global-tag <v>`: covered
- `service monitoring telegraf global-tag <v> value`: covered
- `service monitoring telegraf influxdb tls ca-certificate`: covered
- `service monitoring telegraf influxdb tls certificate`: covered
- `service monitoring telegraf influxdb tls insecure`: covered
- `service monitoring telegraf influxdb tls server-name`: covered
- `service monitoring zabbix-agent vrf`: covered
- `service ntp local-stratum`: covered
- `service ntp ptp port`: covered
- `service ntp server <v> extfield-f323`: covered
- `service ntp server <v> interleave`: covered
- `service ntp server <v> maxpoll`: covered
- `service ntp server <v> minpoll`: covered
- `service ntp server <v> presend`: covered
- `service ntp server <v> ptp`: covered
- `service ntp source-address`: covered
- `service ntp source-interface`: covered
- `service ntp timestamp interface <v>`: covered
- `service ntp timestamp interface <v> receive-filter`: covered
- `service pppoe-server authentication any-login`: covered
- `service pppoe-server authentication radius message-authenticator include-access-request`: covered
- `service pppoe-server authentication radius message-authenticator require-access-response`: covered
- `service pppoe-server ppp-options ipv6-peer-interface-id-secret`: covered
- `service router-advert interface <v> no-flush-dnssl`: covered
- `service router-advert interface <v> no-flush-name-server`: covered
- `service router-advert interface <v> no-remove-on-exit`: covered

Removed:

- `service salt-minion hash`: not covered
- `service salt-minion id`: not covered
- `service salt-minion interval`: not covered
- `service salt-minion master`: not covered
- `service salt-minion master-key`: not covered
- `service salt-minion source-interface`: not covered

**Container**

New:

- `container name <v> allow-host-cgroups`: covered
- `container name <v> stop-timeout`: covered
- `container name <v> tmpfs <v> chown`: covered

**System**

New:

- `system config-management commit-archive location <v>`: covered
- `system config-management commit-archive location <v> ftp authentication password`: covered
- `system config-management commit-archive location <v> ftp authentication username`: covered
- `system config-management commit-archive location <v> ftp path`: covered
- `system config-management commit-archive location <v> ftp port`: covered
- `system config-management commit-archive location <v> ftp server`: covered
- `system config-management commit-archive location <v> ftps authentication password`: covered
- `system config-management commit-archive location <v> ftps authentication username`: covered
- `system config-management commit-archive location <v> ftps path`: covered
- `system config-management commit-archive location <v> ftps port`: covered
- `system config-management commit-archive location <v> ftps server`: covered
- `system config-management commit-archive location <v> git authentication password`: covered
- `system config-management commit-archive location <v> git authentication username`: covered
- `system config-management commit-archive location <v> git path`: covered
- `system config-management commit-archive location <v> git port`: covered
- `system config-management commit-archive location <v> git server`: covered
- `system config-management commit-archive location <v> git transport`: covered
- `system config-management commit-archive location <v> http authentication password`: covered
- `system config-management commit-archive location <v> http authentication username`: covered
- `system config-management commit-archive location <v> http path`: covered
- `system config-management commit-archive location <v> http port`: covered
- `system config-management commit-archive location <v> http server`: covered
- `system config-management commit-archive location <v> https authentication password`: covered
- `system config-management commit-archive location <v> https authentication username`: covered
- `system config-management commit-archive location <v> https path`: covered
- `system config-management commit-archive location <v> https port`: covered
- `system config-management commit-archive location <v> https server`: covered
- `system config-management commit-archive location <v> scp authentication password`: covered
- `system config-management commit-archive location <v> scp authentication username`: covered
- `system config-management commit-archive location <v> scp path`: covered
- `system config-management commit-archive location <v> scp port`: covered
- `system config-management commit-archive location <v> scp server`: covered
- `system config-management commit-archive location <v> sftp authentication password`: covered
- `system config-management commit-archive location <v> sftp authentication username`: covered
- `system config-management commit-archive location <v> sftp path`: covered
- `system config-management commit-archive location <v> sftp port`: covered
- `system config-management commit-archive location <v> sftp server`: covered
- `system config-management commit-archive location <v> ssh authentication password`: covered
- `system config-management commit-archive location <v> ssh authentication username`: covered
- `system config-management commit-archive location <v> ssh path`: covered
- `system config-management commit-archive location <v> ssh port`: covered
- `system config-management commit-archive location <v> ssh server`: covered
- `system config-management commit-archive location <v> tftp path`: covered
- `system config-management commit-archive location <v> tftp port`: covered
- `system config-management commit-archive location <v> tftp server`: covered
- `system config-management commit-archive vrf`: covered
- `system console device <v> kernel`: covered
- `system frr watchfrr-timeout`: covered
- `system option kdump dump-path`: covered
- `system option kdump memory`: covered
- `system watchdog module`: covered
- `system watchdog reboot-timeout`: covered
- `system watchdog shutdown-timeout`: covered
- `system watchdog timeout`: covered

Removed:

- `system config-management commit-archive location`: covered

**VPP**

New:

- `vpp settings resource-allocation memory stats per-node-counters`: covered

</details>

<details>

<summary>2026.02 to 2026.03: 156 new (165 places), 139 removed, 0 changed defaults</summary>

**Interfaces**

New:

- `interfaces vpp bonding <v>`: covered
- `interfaces vpp bonding <v> address`: covered
- `interfaces vpp bonding <v> description`: covered
- `interfaces vpp bonding <v> disable`: covered
- `interfaces vpp bonding <v> hash-policy`: covered
- `interfaces vpp bonding <v> mac`: covered
- `interfaces vpp bonding <v> member interface`: covered
- `interfaces vpp bonding <v> mode`: covered
- `interfaces vpp bonding <v> mtu`: covered
- `interfaces vpp bonding <v> vif <v>`: covered
- `interfaces vpp bonding <v> vif <v> address`: covered
- `interfaces vpp bonding <v> vif <v> description`: covered
- `interfaces vpp bonding <v> vif <v> disable`: covered
- `interfaces vpp bonding <v> vif <v> mtu`: covered
- `interfaces vpp bridge <v>`: covered
- `interfaces vpp bridge <v> description`: covered
- `interfaces vpp bridge <v> member interface <v>`: covered
- `interfaces vpp bridge <v> member interface <v> bvi`: covered
- `interfaces vpp gre <v>`: covered
- `interfaces vpp gre <v> address`: covered
- `interfaces vpp gre <v> description`: covered
- `interfaces vpp gre <v> disable`: covered
- `interfaces vpp gre <v> key`: covered
- `interfaces vpp gre <v> mtu`: covered
- `interfaces vpp gre <v> remote`: covered
- `interfaces vpp gre <v> source-address`: covered
- `interfaces vpp gre <v> tunnel-type`: covered
- `interfaces vpp ipip <v>`: covered
- `interfaces vpp ipip <v> address`: covered
- `interfaces vpp ipip <v> description`: covered
- `interfaces vpp ipip <v> disable`: covered
- `interfaces vpp ipip <v> mtu`: covered
- `interfaces vpp ipip <v> remote`: covered
- `interfaces vpp ipip <v> source-address`: covered
- `interfaces vpp loopback <v>`: covered
- `interfaces vpp loopback <v> address`: covered
- `interfaces vpp loopback <v> description`: covered
- `interfaces vpp loopback <v> disable`: covered
- `interfaces vpp loopback <v> mtu`: covered
- `interfaces vpp loopback <v> vif <v>`: covered
- `interfaces vpp loopback <v> vif <v> address`: covered
- `interfaces vpp loopback <v> vif <v> description`: covered
- `interfaces vpp loopback <v> vif <v> disable`: covered
- `interfaces vpp loopback <v> vif <v> mtu`: covered
- `interfaces vpp vxlan <v>`: covered
- `interfaces vpp vxlan <v> address`: covered
- `interfaces vpp vxlan <v> description`: covered
- `interfaces vpp vxlan <v> disable`: covered
- `interfaces vpp vxlan <v> mtu`: covered
- `interfaces vpp vxlan <v> remote`: covered
- `interfaces vpp vxlan <v> source-address`: covered
- `interfaces vpp vxlan <v> vni`: covered
- `interfaces vpp xconnect <v>`: covered
- `interfaces vpp xconnect <v> description`: covered
- `interfaces vpp xconnect <v> disable`: covered
- `interfaces vpp xconnect <v> member interface`: covered

**Protocols**

New:

- `protocols isis segment-routing srv6 interface` (2 places): not covered
- `protocols isis segment-routing srv6 node-msd max-end-d` (2 places): not covered
- `protocols isis segment-routing srv6 node-msd max-end-pop` (2 places): not covered
- `protocols isis segment-routing srv6 node-msd max-h-encaps` (2 places): not covered
- `protocols isis segment-routing srv6 node-msd max-segs-left` (2 places): not covered
- `protocols ospf area <v> virtual-link <v> authentication null` (2 places): not covered
- `protocols ospf interface <v> authentication null` (2 places): covered in 1
- `protocols segment-routing srv6 encapsulation source-address`: not covered
- `protocols static route <v> interface <v> segments` (2 places): covered in 1
- `protocols static route <v> next-hop <v> segments` (2 places): covered in 1
- `protocols static table <v> route <v> interface <v> segments`: covered
- `protocols static table <v> route <v> next-hop <v> segments`: covered

**VPN**

New:

- `vpn ipsec authentication ppk <v>`: covered
- `vpn ipsec authentication ppk <v> id`: covered
- `vpn ipsec authentication ppk <v> secret`: covered
- `vpn ipsec authentication ppk <v> secret-type`: covered
- `vpn ipsec remote-access connection <v> authentication ppk id`: covered
- `vpn ipsec remote-access connection <v> authentication ppk required`: covered
- `vpn ipsec remote-access connection <v> childless`: covered
- `vpn ipsec site-to-site peer <v> authentication ppk id`: covered
- `vpn ipsec site-to-site peer <v> authentication ppk required`: covered
- `vpn ipsec site-to-site peer <v> childless`: covered

**Service**

New:

- `service dns forwarding zone-cache <v>`: covered
- `service dns forwarding zone-cache <v> options dnssec`: covered
- `service dns forwarding zone-cache <v> options max-zone-size`: covered
- `service dns forwarding zone-cache <v> options refresh interval`: covered
- `service dns forwarding zone-cache <v> options refresh on-reload`: covered
- `service dns forwarding zone-cache <v> options retry-interval`: covered
- `service dns forwarding zone-cache <v> options timeout`: covered
- `service dns forwarding zone-cache <v> options zonemd`: covered
- `service dns forwarding zone-cache <v> source axfr`: covered
- `service dns forwarding zone-cache <v> source url`: covered
- `service router-advert interface <v> prefix <v> base-interface`: covered

**VPP**

New:

- `vpp acl ip tag-name <v> rule <v> tcp-flags is-not-set`: covered
- `vpp acl ip tag-name <v> rule <v> tcp-flags is-set`: covered
- `vpp acl mac interface <v>`: covered
- `vpp acl mac interface <v> tag-name`: covered
- `vpp acl mac tag-name <v>`: covered
- `vpp acl mac tag-name <v> description`: covered
- `vpp acl mac tag-name <v> rule <v>`: covered
- `vpp acl mac tag-name <v> rule <v> action`: covered
- `vpp acl mac tag-name <v> rule <v> description`: covered
- `vpp acl mac tag-name <v> rule <v> mac-address`: covered
- `vpp acl mac tag-name <v> rule <v> mac-mask`: covered
- `vpp acl mac tag-name <v> rule <v> prefix`: covered
- `vpp nat cgnat exclude rule <v>`: covered
- `vpp nat cgnat exclude rule <v> description`: covered
- `vpp nat cgnat exclude rule <v> local-address`: covered
- `vpp nat cgnat exclude rule <v> local-port`: covered
- `vpp nat cgnat exclude rule <v> protocol`: covered
- `vpp nat nat44 address-pool translation address`: covered
- `vpp nat nat44 address-pool translation interface`: covered
- `vpp nat nat44 address-pool twice-nat address`: covered
- `vpp nat nat44 address-pool twice-nat interface`: covered
- `vpp nat nat44 exclude rule <v>`: covered
- `vpp nat nat44 exclude rule <v> description`: covered
- `vpp nat nat44 exclude rule <v> external-interface`: covered
- `vpp nat nat44 exclude rule <v> local-address`: covered
- `vpp nat nat44 exclude rule <v> local-port`: covered
- `vpp nat nat44 exclude rule <v> protocol`: covered
- `vpp nat nat44 interface inside`: covered
- `vpp nat nat44 interface outside`: covered
- `vpp nat nat44 session-limit`: covered
- `vpp nat nat44 static rule <v>`: covered
- `vpp nat nat44 static rule <v> description`: covered
- `vpp nat nat44 static rule <v> external address`: covered
- `vpp nat nat44 static rule <v> external port`: covered
- `vpp nat nat44 static rule <v> local address`: covered
- `vpp nat nat44 static rule <v> local port`: covered
- `vpp nat nat44 static rule <v> options out-to-in-only`: covered
- `vpp nat nat44 static rule <v> options self-twice-nat`: covered
- `vpp nat nat44 static rule <v> options twice-nat`: covered
- `vpp nat nat44 static rule <v> options twice-nat-address`: covered
- `vpp nat nat44 static rule <v> protocol`: covered
- `vpp nat nat44 timeout icmp`: covered
- `vpp nat nat44 timeout tcp-established`: covered
- `vpp nat nat44 timeout tcp-transitory`: covered
- `vpp nat nat44 timeout udp`: covered
- `vpp settings allow-unsupported-nics`: covered
- `vpp settings ignore-kernel-routes`: covered
- `vpp settings interface <v> num-rx-desc`: covered
- `vpp settings interface <v> num-rx-queues`: covered
- `vpp settings interface <v> num-tx-desc`: covered
- `vpp settings interface <v> num-tx-queues`: covered
- `vpp settings interface-rx-mode`: covered
- `vpp settings ipsec-acceleration`: covered
- `vpp settings logging default-level`: covered
- `vpp settings poll-sleep-usec`: covered
- `vpp settings resource-allocation buffers buffers-per-numa`: covered
- `vpp settings resource-allocation buffers data-size`: covered
- `vpp settings resource-allocation buffers page-size`: covered
- `vpp settings resource-allocation cpu-cores`: covered
- `vpp settings resource-allocation ipv6 hash-buckets`: covered
- `vpp settings resource-allocation ipv6 heap-size`: covered
- `vpp settings resource-allocation mac-limit`: covered
- `vpp settings resource-allocation memory main-heap-page-size`: covered
- `vpp settings resource-allocation memory main-heap-size`: covered
- `vpp settings resource-allocation memory physmem-max-size`: covered
- `vpp settings resource-allocation memory stats page-size`: covered
- `vpp settings resource-allocation memory stats size`: covered

Removed:

- `vpp acl ip tag-name <v> rule <v> tcp-flags ack`: not covered
- `vpp acl ip tag-name <v> rule <v> tcp-flags cwr`: not covered
- `vpp acl ip tag-name <v> rule <v> tcp-flags ecn`: not covered
- `vpp acl ip tag-name <v> rule <v> tcp-flags fin`: not covered
- `vpp acl ip tag-name <v> rule <v> tcp-flags not ack`: not covered
- `vpp acl ip tag-name <v> rule <v> tcp-flags not cwr`: not covered
- `vpp acl ip tag-name <v> rule <v> tcp-flags not ecn`: not covered
- `vpp acl ip tag-name <v> rule <v> tcp-flags not fin`: not covered
- `vpp acl ip tag-name <v> rule <v> tcp-flags not psh`: not covered
- `vpp acl ip tag-name <v> rule <v> tcp-flags not rst`: not covered
- `vpp acl ip tag-name <v> rule <v> tcp-flags not syn`: not covered
- `vpp acl ip tag-name <v> rule <v> tcp-flags not urg`: not covered
- `vpp acl ip tag-name <v> rule <v> tcp-flags psh`: not covered
- `vpp acl ip tag-name <v> rule <v> tcp-flags rst`: not covered
- `vpp acl ip tag-name <v> rule <v> tcp-flags syn`: not covered
- `vpp acl ip tag-name <v> rule <v> tcp-flags urg`: not covered
- `vpp acl macip interface <v>`: not covered
- `vpp acl macip interface <v> tag-name`: not covered
- `vpp acl macip tag-name <v>`: not covered
- `vpp acl macip tag-name <v> description`: not covered
- `vpp acl macip tag-name <v> rule <v>`: not covered
- `vpp acl macip tag-name <v> rule <v> action`: not covered
- `vpp acl macip tag-name <v> rule <v> description`: not covered
- `vpp acl macip tag-name <v> rule <v> mac-address`: not covered
- `vpp acl macip tag-name <v> rule <v> mac-mask`: not covered
- `vpp acl macip tag-name <v> rule <v> prefix`: not covered
- `vpp interfaces bonding <v>`: not covered
- `vpp interfaces bonding <v> description`: not covered
- `vpp interfaces bonding <v> disable`: not covered
- `vpp interfaces bonding <v> hash-policy`: not covered
- `vpp interfaces bonding <v> kernel-interface`: not covered
- `vpp interfaces bonding <v> mac`: not covered
- `vpp interfaces bonding <v> member interface`: not covered
- `vpp interfaces bonding <v> mode`: not covered
- `vpp interfaces bridge <v>`: not covered
- `vpp interfaces bridge <v> description`: not covered
- `vpp interfaces bridge <v> disable`: not covered
- `vpp interfaces bridge <v> member interface <v>`: not covered
- `vpp interfaces bridge <v> member interface <v> bvi`: not covered
- `vpp interfaces gre <v>`: not covered
- `vpp interfaces gre <v> description`: not covered
- `vpp interfaces gre <v> disable`: not covered
- `vpp interfaces gre <v> kernel-interface`: not covered
- `vpp interfaces gre <v> mode`: not covered
- `vpp interfaces gre <v> remote`: not covered
- `vpp interfaces gre <v> source-address`: not covered
- `vpp interfaces gre <v> tunnel-type`: not covered
- `vpp interfaces ipip <v>`: not covered
- `vpp interfaces ipip <v> description`: not covered
- `vpp interfaces ipip <v> disable`: not covered
- `vpp interfaces ipip <v> kernel-interface`: not covered
- `vpp interfaces ipip <v> remote`: not covered
- `vpp interfaces ipip <v> source-address`: not covered
- `vpp interfaces loopback <v>`: not covered
- `vpp interfaces loopback <v> description`: not covered
- `vpp interfaces loopback <v> disable`: not covered
- `vpp interfaces loopback <v> kernel-interface`: not covered
- `vpp interfaces vxlan <v>`: not covered
- `vpp interfaces vxlan <v> description`: not covered
- `vpp interfaces vxlan <v> disable`: not covered
- `vpp interfaces vxlan <v> kernel-interface`: not covered
- `vpp interfaces vxlan <v> remote`: not covered
- `vpp interfaces vxlan <v> source-address`: not covered
- `vpp interfaces vxlan <v> vni`: not covered
- `vpp interfaces xconnect <v>`: not covered
- `vpp interfaces xconnect <v> description`: not covered
- `vpp interfaces xconnect <v> disable`: not covered
- `vpp interfaces xconnect <v> member interface`: not covered
- `vpp kernel-interfaces <v>`: not covered
- `vpp kernel-interfaces <v> address`: not covered
- `vpp kernel-interfaces <v> description`: not covered
- `vpp kernel-interfaces <v> disable`: not covered
- `vpp kernel-interfaces <v> mtu`: not covered
- `vpp kernel-interfaces <v> rx-mode`: not covered
- `vpp kernel-interfaces <v> vif <v>`: not covered
- `vpp kernel-interfaces <v> vif <v> address`: not covered
- `vpp kernel-interfaces <v> vif <v> description`: not covered
- `vpp kernel-interfaces <v> vif <v> disable`: not covered
- `vpp kernel-interfaces <v> vif <v> mtu`: not covered
- `vpp nat44 address-pool translation address`: not covered
- `vpp nat44 address-pool translation interface`: not covered
- `vpp nat44 address-pool twice-nat address`: not covered
- `vpp nat44 address-pool twice-nat interface`: not covered
- `vpp nat44 exclude rule <v>`: not covered
- `vpp nat44 exclude rule <v> description`: not covered
- `vpp nat44 exclude rule <v> external-interface`: not covered
- `vpp nat44 exclude rule <v> local-address`: not covered
- `vpp nat44 exclude rule <v> local-port`: not covered
- `vpp nat44 exclude rule <v> protocol`: not covered
- `vpp nat44 interface inside`: not covered
- `vpp nat44 interface outside`: not covered
- `vpp nat44 static rule <v>`: not covered
- `vpp nat44 static rule <v> description`: not covered
- `vpp nat44 static rule <v> external address`: not covered
- `vpp nat44 static rule <v> external port`: not covered
- `vpp nat44 static rule <v> local address`: not covered
- `vpp nat44 static rule <v> local port`: not covered
- `vpp nat44 static rule <v> options out-to-in-only`: not covered
- `vpp nat44 static rule <v> options self-twice-nat`: not covered
- `vpp nat44 static rule <v> options twice-nat`: not covered
- `vpp nat44 static rule <v> options twice-nat-address`: not covered
- `vpp nat44 static rule <v> protocol`: not covered
- `vpp settings buffers buffers-per-numa`: not covered
- `vpp settings buffers data-size`: not covered
- `vpp settings buffers page-size`: not covered
- `vpp settings cpu corelist-workers`: not covered
- `vpp settings cpu main-core`: not covered
- `vpp settings cpu skip-cores`: not covered
- `vpp settings cpu workers`: not covered
- `vpp settings interface <v> dpdk-options num-rx-desc`: not covered
- `vpp settings interface <v> dpdk-options num-rx-queues`: not covered
- `vpp settings interface <v> dpdk-options num-tx-desc`: not covered
- `vpp settings interface <v> dpdk-options num-tx-queues`: not covered
- `vpp settings interface <v> dpdk-options promisc`: not covered
- `vpp settings interface <v> rx-mode`: not covered
- `vpp settings ipsec interface-type`: not covered
- `vpp settings ipsec netlink batch-delay-ms`: not covered
- `vpp settings ipsec netlink batch-size`: not covered
- `vpp settings ipsec netlink rx-buffer-size`: not covered
- `vpp settings ipv6 hash-buckets`: not covered
- `vpp settings ipv6 heap-size`: not covered
- `vpp settings l2learn limit`: not covered
- `vpp settings lcp ignore-kernel-routes`: not covered
- `vpp settings lcp netlink batch-delay-ms`: not covered
- `vpp settings lcp netlink batch-size`: not covered
- `vpp settings lcp netlink rx-buffer-size`: not covered
- `vpp settings logging default-log-level`: not covered
- `vpp settings memory main-heap-page-size`: not covered
- `vpp settings memory main-heap-size`: not covered
- `vpp settings nat44 session-limit`: not covered
- `vpp settings nat44 timeout icmp`: not covered
- `vpp settings nat44 timeout tcp-established`: not covered
- `vpp settings nat44 timeout tcp-transitory`: not covered
- `vpp settings nat44 timeout udp`: not covered
- `vpp settings nat44 workers`: not covered
- `vpp settings physmem max-size`: not covered
- `vpp settings statseg page-size`: not covered
- `vpp settings statseg size`: not covered
- `vpp settings unix poll-sleep-usec`: not covered

</details>

<details>

<summary>2025.11 to 2026.02: 85 new (94 places), 9 removed, 3 changed defaults (6 places)</summary>

**Interfaces**

New:

- `interfaces ethernet <v> interrupt-coalescing adaptive-rx`: covered
- `interfaces ethernet <v> interrupt-coalescing adaptive-tx`: covered
- `interfaces ethernet <v> interrupt-coalescing cqe-mode-rx`: covered
- `interfaces ethernet <v> interrupt-coalescing cqe-mode-tx`: covered
- `interfaces ethernet <v> interrupt-coalescing pkt-rate-high`: covered
- `interfaces ethernet <v> interrupt-coalescing pkt-rate-low`: covered
- `interfaces ethernet <v> interrupt-coalescing rx-frame-high`: covered
- `interfaces ethernet <v> interrupt-coalescing rx-frame-low`: covered
- `interfaces ethernet <v> interrupt-coalescing rx-frames`: covered
- `interfaces ethernet <v> interrupt-coalescing rx-frames-irq`: covered
- `interfaces ethernet <v> interrupt-coalescing rx-usecs`: covered
- `interfaces ethernet <v> interrupt-coalescing rx-usecs-high`: covered
- `interfaces ethernet <v> interrupt-coalescing rx-usecs-irq`: covered
- `interfaces ethernet <v> interrupt-coalescing rx-usecs-low`: covered
- `interfaces ethernet <v> interrupt-coalescing sample-interval`: covered
- `interfaces ethernet <v> interrupt-coalescing stats-block-usecs`: covered
- `interfaces ethernet <v> interrupt-coalescing tx-aggr-max-bytes`: covered
- `interfaces ethernet <v> interrupt-coalescing tx-aggr-max-frames`: covered
- `interfaces ethernet <v> interrupt-coalescing tx-aggr-time-usecs`: covered
- `interfaces ethernet <v> interrupt-coalescing tx-frame-high`: covered
- `interfaces ethernet <v> interrupt-coalescing tx-frame-low`: covered
- `interfaces ethernet <v> interrupt-coalescing tx-frames`: covered
- `interfaces ethernet <v> interrupt-coalescing tx-frames-irq`: covered
- `interfaces ethernet <v> interrupt-coalescing tx-usecs`: covered
- `interfaces ethernet <v> interrupt-coalescing tx-usecs-high`: covered
- `interfaces ethernet <v> interrupt-coalescing tx-usecs-irq`: covered
- `interfaces ethernet <v> interrupt-coalescing tx-usecs-low`: covered
- `interfaces openvpn <v> encryption data-ciphers-fallback`: covered

**Protocols**

New:

- `protocols bgp bmp target <v> monitor ipv4-unicast local-rib` (2 places): not covered
- `protocols bgp bmp target <v> monitor ipv6-unicast local-rib` (2 places): not covered
- `protocols isis traffic-engineering export` (2 places): not covered
- `protocols segment-routing srv6 locator <v> format`: not covered
- `protocols traffic-engineering admin-group <v>`: not covered
- `protocols traffic-engineering admin-group <v> bit-position`: not covered
- `protocols traffic-engineering interface <v>`: not covered
- `protocols traffic-engineering interface <v> admin-group`: not covered
- `protocols traffic-engineering interface <v> max-bandwidth`: not covered
- `protocols traffic-engineering interface <v> max-reservable-bandwidth`: not covered
- `protocols traffic-engineering interface <v> metric`: not covered

Changed defaults:

| Option | Before | After | App |
| --- | --- | --- | --- |
| `protocols isis lsp-gen-interval` (2 places) | none | `30` | not covered |
| `protocols isis lsp-refresh-interval` (2 places) | none | `900` | not covered |
| `protocols isis max-lsp-lifetime` (2 places) | none | `1200` | not covered |

**Firewall**

New:

- `firewall global-options geoip maxmind-account-id`: covered
- `firewall global-options geoip maxmind-license-key`: covered
- `firewall global-options geoip maxmind-lite`: covered
- `firewall global-options geoip provider`: covered

**NAT**

New:

- `nat66 destination rule <v> source group address-group`: covered
- `nat66 destination rule <v> source group domain-group`: covered
- `nat66 destination rule <v> source group mac-group`: covered
- `nat66 destination rule <v> source group network-group`: covered
- `nat66 destination rule <v> source group port-group`: covered
- `nat66 source rule <v> source group address-group`: covered
- `nat66 source rule <v> source group domain-group`: covered
- `nat66 source rule <v> source group mac-group`: covered
- `nat66 source rule <v> source group network-group`: covered
- `nat66 source rule <v> source group port-group`: covered

**VPN**

New:

- `vpn ipsec remote-access connection <v> authentication always-send-cert`: covered
- `vpn openconnect authentication mode certificate user-identifier-field`: covered

**Service**

New:

- `service dhcp-server client-class <v>` (2 places): covered in 1
- `service dhcp-server client-class <v> disable` (2 places): covered in 1
- `service dhcp-server client-class <v> relay-agent-information circuit-id` (2 places): covered in 1
- `service dhcp-server client-class <v> relay-agent-information remote-id` (2 places): covered in 1
- `service dhcp-server shared-network-name <v> subnet <v> client-class` (2 places): covered in 1
- `service dhcp-server shared-network-name <v> subnet <v> range <v> client-class` (2 places): covered in 1
- `service router-advert interface <v> captive-portal`: covered
- `service ssh cipher`: covered
- `service ssh fido pin-required`: covered
- `service ssh fido touch-required`: covered

Removed:

- `service pppoe-server interface <v> vpp-cp`: not covered
- `service ssh ciphers`: not covered

**Container**

New:

- `container name <v> health-check command`: covered
- `container name <v> health-check interval`: covered
- `container name <v> health-check retry`: covered
- `container name <v> health-check timeout`: covered

**System**

New:

- `system syslog remote <v> tls auth-mode`: covered
- `system syslog remote <v> tls ca-certificate`: covered
- `system syslog remote <v> tls certificate`: covered
- `system syslog remote <v> tls permitted-peer`: covered

**VPP**

New:

- `vpp ipfix active-timeout`: not covered
- `vpp ipfix collector <v>`: not covered
- `vpp ipfix collector <v> path-mtu`: not covered
- `vpp ipfix collector <v> port`: not covered
- `vpp ipfix collector <v> source-address`: not covered
- `vpp ipfix collector <v> template-interval`: not covered
- `vpp ipfix collector <v> udp-checksum`: not covered
- `vpp ipfix flowprobe-record`: not covered
- `vpp ipfix inactive-timeout`: not covered
- `vpp ipfix interface <v>`: not covered
- `vpp ipfix interface <v> direction`: not covered
- `vpp ipfix interface <v> flow-variant`: not covered

Removed:

- `vpp settings interface <v> driver`: not covered
- `vpp settings interface <v> xdp-options num-rx-queues`: not covered
- `vpp settings interface <v> xdp-options promisc`: not covered
- `vpp settings interface <v> xdp-options rx-queue-size`: not covered
- `vpp settings interface <v> xdp-options tx-queue-size`: not covered
- `vpp settings interface <v> xdp-options zero-copy`: not covered
- `vpp settings nat44 no-forwarding`: not covered

</details>

## Covered, but never tested

These options have a field, but no e2e test has set them on any version. "7 of 27 places" means that 27 places are covered, and 7 of them were never tested.

<details>

<summary>Interfaces: 254 never tested (1659 places)</summary>

- `interfaces <v>` (7 of 27 places)
- `interfaces <v> address` (22 of 40 places)
- `interfaces <v> description` (39 of 45 places)
- `interfaces <v> dhcp-options client-id` (23 of 24 places)
- `interfaces <v> dhcp-options default-route-distance` (23 of 24 places)
- `interfaces <v> dhcp-options host-name` (24 places)
- `interfaces <v> dhcp-options mtu` (24 places)
- `interfaces <v> dhcp-options no-default-route` (24 places)
- `interfaces <v> dhcp-options reject` (24 places)
- `interfaces <v> dhcp-options user-class` (24 places)
- `interfaces <v> dhcp-options vendor-class-id` (23 of 24 places)
- `interfaces <v> dhcpv6-options duid` (25 places)
- `interfaces <v> dhcpv6-options no-release` (24 of 25 places)
- `interfaces <v> dhcpv6-options no-request-dns` (24 of 25 places)
- `interfaces <v> dhcpv6-options no-request-domain-name` (25 places)
- `interfaces <v> dhcpv6-options parameters-only` (25 places)
- `interfaces <v> dhcpv6-options pd <v>` (24 of 25 places)
- `interfaces <v> dhcpv6-options pd <v> interface <v>` (24 of 25 places)
- `interfaces <v> dhcpv6-options pd <v> interface <v> address` (24 of 25 places)
- `interfaces <v> dhcpv6-options pd <v> interface <v> sla-id` (24 of 25 places)
- `interfaces <v> dhcpv6-options pd <v> length` (24 of 25 places)
- `interfaces <v> dhcpv6-options rapid-commit` (25 places)
- `interfaces <v> dhcpv6-options temporary` (25 places)
- `interfaces <v> disable` (41 of 43 places)
- `interfaces <v> disable-link-detect` (22 of 23 places)
- `interfaces <v> eapol passphrase` (2 places)
- `interfaces <v> egress-qos` (4 of 6 places)
- `interfaces <v> hash-policy` (2 places)
- `interfaces <v> ingress-qos` (5 of 6 places)
- `interfaces <v> ip adjust-mss` (28 of 31 places)
- `interfaces <v> ip arp-cache-timeout` (30 places)
- `interfaces <v> ip disable-arp-filter` (30 places)
- `interfaces <v> ip disable-forwarding` (30 of 32 places)
- `interfaces <v> ip enable-arp-accept` (30 places)
- `interfaces <v> ip enable-arp-announce` (30 places)
- `interfaces <v> ip enable-arp-ignore` (30 places)
- `interfaces <v> ip enable-directed-broadcast` (30 places)
- `interfaces <v> ip enable-proxy-arp` (29 of 30 places)
- `interfaces <v> ip proxy-arp-pvlan` (30 places)
- `interfaces <v> ip source-validation` (31 of 33 places)
- `interfaces <v> ipv6 accept-dad` (30 places)
- `interfaces <v> ipv6 address autoconf` (30 of 31 places)
- `interfaces <v> ipv6 address eui64` (31 places)
- `interfaces <v> ipv6 address interface-identifier` (28 places)
- `interfaces <v> ipv6 address no-default-link-local` (31 places)
- `interfaces <v> ipv6 adjust-mss` (31 places)
- `interfaces <v> ipv6 base-reachable-time` (30 places)
- `interfaces <v> ipv6 disable-forwarding` (32 places)
- `interfaces <v> ipv6 dup-addr-detect-transmits` (29 of 30 places)
- `interfaces <v> ipv6 source-validation` (29 of 30 places)
- `interfaces <v> mac` (26 places)
- `interfaces <v> member interface` (2 of 3 places)
- `interfaces <v> mirror egress` (33 places)
- `interfaces <v> mirror ingress` (31 of 33 places)
- `interfaces <v> mtu` (34 of 40 places)
- `interfaces <v> netns` (2 places)
- `interfaces <v> parameters ip df` (2 places)
- `interfaces <v> parameters ip tos` (3 places)
- `interfaces <v> parameters ipv6 flowlabel` (3 places)
- `interfaces <v> per-client-thread` (2 places)
- `interfaces <v> protocol` (5 of 6 places)
- `interfaces <v> redirect` (30 of 33 places)
- `interfaces <v> remote` (3 of 7 places)
- `interfaces <v> source-address` (3 of 6 places)
- `interfaces <v> source-interface` (2 of 5 places)
- `interfaces <v> vif <v>` (5 of 8 places)
- `interfaces <v> vif-s <v>` (3 of 5 places)
- `interfaces <v> vif-s <v> vif-c <v>` (3 of 5 places)
- `interfaces <v> vrf` (27 of 34 places)
- `interfaces bonding <v> eapol ca-certificate`
- `interfaces bonding <v> eapol certificate`
- `interfaces bonding <v> evpn uplink`
- `interfaces bonding <v> lacp-rate`
- `interfaces bonding <v> min-links`
- `interfaces bridge <v> member interface <v> root-guard`
- `interfaces ethernet <v> disable-flow-control`
- `interfaces ethernet <v> duplex`
- `interfaces ethernet <v> interrupt-coalescing adaptive-rx`
- `interfaces ethernet <v> interrupt-coalescing adaptive-tx`
- `interfaces ethernet <v> interrupt-coalescing cqe-mode-rx`
- `interfaces ethernet <v> interrupt-coalescing cqe-mode-tx`
- `interfaces ethernet <v> interrupt-coalescing pkt-rate-high`
- `interfaces ethernet <v> interrupt-coalescing pkt-rate-low`
- `interfaces ethernet <v> interrupt-coalescing rx-frame-high`
- `interfaces ethernet <v> interrupt-coalescing rx-frame-low`
- `interfaces ethernet <v> interrupt-coalescing rx-frames-irq`
- `interfaces ethernet <v> interrupt-coalescing rx-usecs`
- `interfaces ethernet <v> interrupt-coalescing rx-usecs-high`
- `interfaces ethernet <v> interrupt-coalescing rx-usecs-irq`
- `interfaces ethernet <v> interrupt-coalescing rx-usecs-low`
- `interfaces ethernet <v> interrupt-coalescing sample-interval`
- `interfaces ethernet <v> interrupt-coalescing stats-block-usecs`
- `interfaces ethernet <v> interrupt-coalescing tx-aggr-max-bytes`
- `interfaces ethernet <v> interrupt-coalescing tx-aggr-max-frames`
- `interfaces ethernet <v> interrupt-coalescing tx-aggr-time-usecs`
- `interfaces ethernet <v> interrupt-coalescing tx-frame-high`
- `interfaces ethernet <v> interrupt-coalescing tx-frame-low`
- `interfaces ethernet <v> interrupt-coalescing tx-frames`
- `interfaces ethernet <v> interrupt-coalescing tx-frames-irq`
- `interfaces ethernet <v> interrupt-coalescing tx-usecs`
- `interfaces ethernet <v> interrupt-coalescing tx-usecs-high`
- `interfaces ethernet <v> interrupt-coalescing tx-usecs-irq`
- `interfaces ethernet <v> interrupt-coalescing tx-usecs-low`
- `interfaces ethernet <v> offload gso`
- `interfaces ethernet <v> offload hw-tc-offload`
- `interfaces ethernet <v> offload lro`
- `interfaces ethernet <v> offload rfs`
- `interfaces ethernet <v> offload rx`
- `interfaces ethernet <v> offload sg`
- `interfaces ethernet <v> offload tso`
- `interfaces ethernet <v> ring-buffer tx`
- `interfaces ethernet <v> speed`
- `interfaces ethernet <v> switchdev`
- `interfaces geneve <v> parameters ip innerproto`
- `interfaces geneve <v> parameters ip ttl`
- `interfaces geneve <v> port`
- `interfaces l2tpv3 <v> destination-port`
- `interfaces l2tpv3 <v> encapsulation`
- `interfaces macsec <v> security mka priority`
- `interfaces macsec <v> security replay-window`
- `interfaces macsec <v> security static key`
- `interfaces macsec <v> security static peer <v>`
- `interfaces macsec <v> security static peer <v> disable`
- `interfaces macsec <v> security static peer <v> key`
- `interfaces macsec <v> security static peer <v> mac`
- `interfaces openvpn <v> device-type`
- `interfaces openvpn <v> encryption data-ciphers`
- `interfaces openvpn <v> ip-version`
- `interfaces openvpn <v> keep-alive interval`
- `interfaces openvpn <v> local-address <v> subnet-mask`
- `interfaces openvpn <v> local-host`
- `interfaces openvpn <v> offload dco`
- `interfaces openvpn <v> protocol`
- `interfaces openvpn <v> server bridge disable`
- `interfaces openvpn <v> server bridge gateway`
- `interfaces openvpn <v> server bridge start`
- `interfaces openvpn <v> server bridge stop`
- `interfaces openvpn <v> server bridge subnet-mask`
- `interfaces openvpn <v> server client <v> push-route`
- `interfaces openvpn <v> server client-ip-pool disable`
- `interfaces openvpn <v> server client-ip-pool subnet-mask`
- `interfaces openvpn <v> server client-ipv6-pool base`
- `interfaces openvpn <v> server client-ipv6-pool disable`
- `interfaces openvpn <v> server domain-name`
- `interfaces openvpn <v> server max-connections`
- `interfaces openvpn <v> server mfa totp challenge`
- `interfaces openvpn <v> server mfa totp digits`
- `interfaces openvpn <v> server mfa totp drift`
- `interfaces openvpn <v> server mfa totp slop`
- `interfaces openvpn <v> server mfa totp step`
- `interfaces openvpn <v> server push-route <v> metric`
- `interfaces openvpn <v> server topology`
- `interfaces openvpn <v> tls auth-key`
- `interfaces openvpn <v> tls dh-params`
- `interfaces openvpn <v> tls tls-version-min`
- `interfaces openvpn <v> use-lzo-compression`
- `interfaces pppoe <v> access-concentrator`
- `interfaces pppoe <v> holdoff`
- `interfaces pppoe <v> host-uniq`
- `interfaces pppoe <v> idle-timeout`
- `interfaces pppoe <v> local-address`
- `interfaces pppoe <v> mru`
- `interfaces pppoe <v> remote-address`
- `interfaces pppoe <v> service-name`
- `interfaces pseudo-ethernet <v> anycast-gateway`
- `interfaces sstpc <v> default-route-distance`
- `interfaces sstpc <v> no-default-route`
- `interfaces sstpc <v> no-peer-dns`
- `interfaces tunnel <v> 6rd-prefix`
- `interfaces tunnel <v> 6rd-relay-prefix`
- `interfaces tunnel <v> parameters erspan direction`
- `interfaces tunnel <v> parameters erspan hw-id`
- `interfaces tunnel <v> parameters erspan index`
- `interfaces tunnel <v> parameters erspan version`
- `interfaces tunnel <v> parameters ip ignore-df`
- `interfaces tunnel <v> parameters ip no-pmtu-discovery`
- `interfaces tunnel <v> parameters ipv6 encaplimit`
- `interfaces tunnel <v> parameters ipv6 hoplimit`
- `interfaces tunnel <v> parameters ipv6 tclass`
- `interfaces vpp bonding <v> mode`
- `interfaces vpp bridge <v> member interface <v>`
- `interfaces vpp bridge <v> member interface <v> bvi`
- `interfaces vpp gre <v> key`
- `interfaces vpp gre <v> tunnel-type`
- `interfaces vpp vxlan <v> vni`
- `interfaces vxlan <v> gbp`
- `interfaces vxlan <v> gpe`
- `interfaces vxlan <v> group`
- `interfaces vxlan <v> parameters external`
- `interfaces vxlan <v> parameters neighbor-suppress`
- `interfaces vxlan <v> parameters nolearning`
- `interfaces vxlan <v> parameters vni-filter`
- `interfaces vxlan <v> port`
- `interfaces vxlan <v> vlan-to-vni <v>`
- `interfaces vxlan <v> vlan-to-vni <v> description`
- `interfaces vxlan <v> vlan-to-vni <v> vni`
- `interfaces wireguard <v> fwmark`
- `interfaces wireguard <v> max-dns-retry`
- `interfaces wireguard <v> peer <v> address`
- `interfaces wireguard <v> peer <v> disable`
- `interfaces wireless <v> bssid`
- `interfaces wireless <v> capabilities he antenna-pattern-fixed`
- `interfaces wireless <v> capabilities he beamform multi-user-beamformer`
- `interfaces wireless <v> capabilities he beamform single-user-beamformee`
- `interfaces wireless <v> capabilities he beamform single-user-beamformer`
- `interfaces wireless <v> capabilities he bss-color`
- `interfaces wireless <v> capabilities he center-channel-freq freq-1`
- `interfaces wireless <v> capabilities he center-channel-freq freq-2`
- `interfaces wireless <v> capabilities he channel-set-width`
- `interfaces wireless <v> capabilities he coding-scheme`
- `interfaces wireless <v> capabilities ht 40mhz-incapable`
- `interfaces wireless <v> capabilities ht auto-powersave`
- `interfaces wireless <v> capabilities ht delayed-block-ack`
- `interfaces wireless <v> capabilities ht dsss-cck-40`
- `interfaces wireless <v> capabilities ht greenfield`
- `interfaces wireless <v> capabilities ht ldpc`
- `interfaces wireless <v> capabilities ht lsig-protection`
- `interfaces wireless <v> capabilities ht max-amsdu`
- `interfaces wireless <v> capabilities ht smps`
- `interfaces wireless <v> capabilities ht stbc rx`
- `interfaces wireless <v> capabilities ht stbc tx`
- `interfaces wireless <v> capabilities require-he`
- `interfaces wireless <v> capabilities require-ht`
- `interfaces wireless <v> capabilities require-vht`
- `interfaces wireless <v> capabilities vht antenna-count`
- `interfaces wireless <v> capabilities vht antenna-pattern-fixed`
- `interfaces wireless <v> capabilities vht beamform`
- `interfaces wireless <v> capabilities vht center-channel-freq freq-2`
- `interfaces wireless <v> capabilities vht ldpc`
- `interfaces wireless <v> capabilities vht link-adaptation`
- `interfaces wireless <v> capabilities vht max-mpdu`
- `interfaces wireless <v> capabilities vht max-mpdu-exp`
- `interfaces wireless <v> capabilities vht short-gi`
- `interfaces wireless <v> capabilities vht stbc rx`
- `interfaces wireless <v> capabilities vht stbc tx`
- `interfaces wireless <v> capabilities vht tx-powersave`
- `interfaces wireless <v> capabilities vht vht-cf`
- `interfaces wireless <v> enable-bf-protection`
- `interfaces wireless <v> expunge-failing-stations`
- `interfaces wireless <v> security station-address accept mac`
- `interfaces wireless <v> security station-address mode`
- `interfaces wireless <v> security wep key`
- `interfaces wireless <v> security wpa group-cipher`
- `interfaces wireless <v> security wpa group-mgmt-cipher`
- `interfaces wireless <v> security wpa radius server <v>`
- `interfaces wireless <v> security wpa radius server <v> accounting`
- `interfaces wireless <v> security wpa radius server <v> disable`
- `interfaces wireless <v> security wpa radius server <v> key`
- `interfaces wireless <v> security wpa radius server <v> port`
- `interfaces wireless <v> security wpa radius source-address`
- `interfaces wireless <v> security wpa username`
- `interfaces wireless <v> stationary-ap`
- `interfaces wwan <v> connect-on-demand`
- `netns name <v> description`

</details>

<details>

<summary>Protocols: 166 never tested</summary>

- `protocols bgp address-family ipv4-unicast redistribute babel metric`
- `protocols bgp address-family ipv4-unicast redistribute isis metric`
- `protocols bgp address-family ipv4-unicast redistribute kernel metric`
- `protocols bgp address-family ipv4-unicast redistribute nhrp metric`
- `protocols bgp address-family ipv4-unicast redistribute ospf metric`
- `protocols bgp address-family ipv4-unicast redistribute rip metric`
- `protocols bgp address-family ipv4-unicast redistribute static metric`
- `protocols bgp address-family ipv6-unicast redistribute babel metric`
- `protocols bgp address-family ipv6-unicast redistribute connected metric`
- `protocols bgp address-family ipv6-unicast redistribute isis metric`
- `protocols bgp address-family ipv6-unicast redistribute kernel metric`
- `protocols bgp address-family ipv6-unicast redistribute nhrp metric`
- `protocols bgp address-family ipv6-unicast redistribute ospfv3 metric`
- `protocols bgp address-family ipv6-unicast redistribute ripng metric`
- `protocols bgp address-family ipv6-unicast redistribute static metric`
- `protocols bgp neighbor <v> address-family ipv4-unicast maximum-prefix`
- `protocols bgp neighbor <v> address-family ipv4-unicast soft-reconfiguration inbound`
- `protocols bgp neighbor <v> address-family ipv6-unicast maximum-prefix`
- `protocols bgp neighbor <v> address-family ipv6-unicast soft-reconfiguration inbound`
- `protocols bgp neighbor <v> interface peer-group`
- `protocols bgp neighbor <v> interface v6only peer-group`
- `protocols bgp neighbor <v> interface v6only remote-as`
- `protocols bgp neighbor <v> passive`
- `protocols bgp neighbor <v> update-source`
- `protocols bgp peer-group <v> address-family ipv4-unicast maximum-prefix`
- `protocols bgp peer-group <v> address-family ipv4-unicast soft-reconfiguration inbound`
- `protocols bgp peer-group <v> address-family ipv6-unicast maximum-prefix`
- `protocols bgp peer-group <v> address-family ipv6-unicast soft-reconfiguration inbound`
- `protocols bgp peer-group <v> description`
- `protocols bgp peer-group <v> ebgp-multihop`
- `protocols bgp peer-group <v> passive`
- `protocols bgp peer-group <v> password`
- `protocols bgp peer-group <v> shutdown`
- `protocols bgp peer-group <v> update-source`
- `protocols ospf area <v> area-type nssa default-cost`
- `protocols ospf area <v> area-type stub default-cost`
- `protocols ospf area <v> range <v> not-advertise`
- `protocols ospf area <v> range <v> substitute`
- `protocols ospf auto-cost reference-bandwidth`
- `protocols ospf default-information originate always`
- `protocols ospf default-information originate metric`
- `protocols ospf default-information originate metric-type`
- `protocols ospf default-metric`
- `protocols ospf distance global`
- `protocols ospf distance ospf inter-area`
- `protocols ospf distance ospf intra-area`
- `protocols ospf interface <v> area`
- `protocols ospf interface <v> authentication null`
- `protocols ospf interface <v> authentication plaintext-password`
- `protocols ospf interface <v> dead-interval`
- `protocols ospf interface <v> hello-interval`
- `protocols ospf interface <v> mtu-ignore`
- `protocols ospf interface <v> network`
- `protocols ospf interface <v> priority`
- `protocols ospf parameters router-id`
- `protocols ospf redistribute babel metric`
- `protocols ospf redistribute babel metric-type`
- `protocols ospf redistribute bgp metric`
- `protocols ospf redistribute bgp metric-type`
- `protocols ospf redistribute connected metric`
- `protocols ospf redistribute connected metric-type`
- `protocols ospf redistribute isis metric`
- `protocols ospf redistribute isis metric-type`
- `protocols ospf redistribute kernel metric`
- `protocols ospf redistribute kernel metric-type`
- `protocols ospf redistribute nhrp metric`
- `protocols ospf redistribute nhrp metric-type`
- `protocols ospf redistribute rip metric`
- `protocols ospf redistribute rip metric-type`
- `protocols ospf redistribute static metric`
- `protocols ospfv3 area <v> area-type nssa default-information-originate`
- `protocols ospfv3 area <v> area-type nssa no-summary`
- `protocols ospfv3 area <v> area-type stub no-summary`
- `protocols ospfv3 area <v> range <v> not-advertise`
- `protocols ospfv3 auto-cost reference-bandwidth`
- `protocols ospfv3 default-information originate always`
- `protocols ospfv3 default-information originate metric`
- `protocols ospfv3 default-information originate metric-type`
- `protocols ospfv3 distance global`
- `protocols ospfv3 distance ospfv3 external`
- `protocols ospfv3 distance ospfv3 inter-area`
- `protocols ospfv3 distance ospfv3 intra-area`
- `protocols ospfv3 interface <v> cost`
- `protocols ospfv3 interface <v> dead-interval`
- `protocols ospfv3 interface <v> hello-interval`
- `protocols ospfv3 interface <v> mtu-ignore`
- `protocols ospfv3 interface <v> network`
- `protocols ospfv3 interface <v> priority`
- `protocols ospfv3 parameters router-id`
- `protocols ospfv3 redistribute babel metric`
- `protocols ospfv3 redistribute babel metric-type`
- `protocols ospfv3 redistribute bgp metric`
- `protocols ospfv3 redistribute bgp metric-type`
- `protocols ospfv3 redistribute connected metric`
- `protocols ospfv3 redistribute connected metric-type`
- `protocols ospfv3 redistribute isis metric`
- `protocols ospfv3 redistribute isis metric-type`
- `protocols ospfv3 redistribute kernel metric`
- `protocols ospfv3 redistribute kernel metric-type`
- `protocols ospfv3 redistribute ripng metric`
- `protocols ospfv3 redistribute ripng metric-type`
- `protocols ospfv3 redistribute static metric`
- `protocols ospfv3 redistribute static metric-type`
- `protocols static route <v> blackhole disable`
- `protocols static route <v> dhcp-interface`
- `protocols static route <v> interface <v> disable`
- `protocols static route <v> interface <v> distance`
- `protocols static route <v> interface <v> segments`
- `protocols static route <v> interface <v> vrf`
- `protocols static route <v> next-hop <v> segments`
- `protocols static route6 <v> blackhole disable`
- `protocols static route6 <v> blackhole distance`
- `protocols static route6 <v> blackhole tag`
- `protocols static route6 <v> description`
- `protocols static route6 <v> interface <v>`
- `protocols static route6 <v> interface <v> disable`
- `protocols static route6 <v> interface <v> distance`
- `protocols static route6 <v> interface <v> segments`
- `protocols static route6 <v> interface <v> vrf`
- `protocols static route6 <v> next-hop <v> bfd multi-hop source-address`
- `protocols static route6 <v> next-hop <v> bfd profile`
- `protocols static route6 <v> next-hop <v> disable`
- `protocols static route6 <v> next-hop <v> distance`
- `protocols static route6 <v> next-hop <v> segments`
- `protocols static route6 <v> next-hop <v> vrf`
- `protocols static route6 <v> reject disable`
- `protocols static route6 <v> reject distance`
- `protocols static route6 <v> reject tag`
- `protocols static table <v> route <v> blackhole disable`
- `protocols static table <v> route <v> blackhole tag`
- `protocols static table <v> route <v> description`
- `protocols static table <v> route <v> dhcp-interface`
- `protocols static table <v> route <v> interface <v> disable`
- `protocols static table <v> route <v> interface <v> distance`
- `protocols static table <v> route <v> interface <v> segments`
- `protocols static table <v> route <v> interface <v> vrf`
- `protocols static table <v> route <v> next-hop <v>`
- `protocols static table <v> route <v> next-hop <v> bfd multi-hop source-address`
- `protocols static table <v> route <v> next-hop <v> bfd profile`
- `protocols static table <v> route <v> next-hop <v> disable`
- `protocols static table <v> route <v> next-hop <v> distance`
- `protocols static table <v> route <v> next-hop <v> interface`
- `protocols static table <v> route <v> next-hop <v> segments`
- `protocols static table <v> route <v> next-hop <v> vrf`
- `protocols static table <v> route <v> reject disable`
- `protocols static table <v> route <v> reject distance`
- `protocols static table <v> route <v> reject tag`
- `protocols static table <v> route6 <v> blackhole disable`
- `protocols static table <v> route6 <v> blackhole distance`
- `protocols static table <v> route6 <v> blackhole tag`
- `protocols static table <v> route6 <v> description`
- `protocols static table <v> route6 <v> interface <v>`
- `protocols static table <v> route6 <v> interface <v> disable`
- `protocols static table <v> route6 <v> interface <v> distance`
- `protocols static table <v> route6 <v> interface <v> segments`
- `protocols static table <v> route6 <v> interface <v> vrf`
- `protocols static table <v> route6 <v> next-hop <v> bfd multi-hop source-address`
- `protocols static table <v> route6 <v> next-hop <v> bfd profile`
- `protocols static table <v> route6 <v> next-hop <v> disable`
- `protocols static table <v> route6 <v> next-hop <v> distance`
- `protocols static table <v> route6 <v> next-hop <v> interface`
- `protocols static table <v> route6 <v> next-hop <v> segments`
- `protocols static table <v> route6 <v> next-hop <v> vrf`
- `protocols static table <v> route6 <v> reject disable`
- `protocols static table <v> route6 <v> reject distance`
- `protocols static table <v> route6 <v> reject tag`

</details>

<details>

<summary>Load Balancing: 79 never tested</summary>

- `load-balancing haproxy backend <v> balance`
- `load-balancing haproxy backend <v> description`
- `load-balancing haproxy backend <v> health-check`
- `load-balancing haproxy backend <v> http-check expect status`
- `load-balancing haproxy backend <v> http-check expect string`
- `load-balancing haproxy backend <v> http-check method`
- `load-balancing haproxy backend <v> http-response-headers <v>`
- `load-balancing haproxy backend <v> http-response-headers <v> value`
- `load-balancing haproxy backend <v> http-server-close`
- `load-balancing haproxy backend <v> logging facility <v>`
- `load-balancing haproxy backend <v> logging facility <v> level`
- `load-balancing haproxy backend <v> mode`
- `load-balancing haproxy backend <v> rule <v>`
- `load-balancing haproxy backend <v> rule <v> domain-name`
- `load-balancing haproxy backend <v> rule <v> set redirect-location`
- `load-balancing haproxy backend <v> rule <v> set server`
- `load-balancing haproxy backend <v> rule <v> ssl`
- `load-balancing haproxy backend <v> rule <v> url-path begin`
- `load-balancing haproxy backend <v> rule <v> url-path end`
- `load-balancing haproxy backend <v> rule <v> url-path exact`
- `load-balancing haproxy backend <v> rule <v> wildcard-domain`
- `load-balancing haproxy backend <v> server <v> backup`
- `load-balancing haproxy backend <v> server <v> check port`
- `load-balancing haproxy backend <v> server <v> send-proxy`
- `load-balancing haproxy backend <v> server <v> send-proxy-v2`
- `load-balancing haproxy backend <v> ssl ca-certificate`
- `load-balancing haproxy backend <v> timeout check`
- `load-balancing haproxy backend <v> timeout connect`
- `load-balancing haproxy backend <v> timeout server`
- `load-balancing haproxy backend <v> timeout tunnel`
- `load-balancing haproxy global-parameters logging facility <v>`
- `load-balancing haproxy global-parameters logging facility <v> level`
- `load-balancing haproxy global-parameters max-connections`
- `load-balancing haproxy global-parameters ssl-bind-ciphers`
- `load-balancing haproxy service <v> http-compression algorithm`
- `load-balancing haproxy service <v> http-compression mime-type`
- `load-balancing haproxy service <v> listen-address <v>`
- `load-balancing haproxy service <v> listen-address <v> accept-proxy`
- `load-balancing haproxy service <v> logging facility <v> level`
- `load-balancing haproxy service <v> mode`
- `load-balancing haproxy service <v> redirect-http-to-https`
- `load-balancing haproxy service <v> rule <v> domain-name`
- `load-balancing haproxy service <v> rule <v> set redirect-location`
- `load-balancing haproxy service <v> rule <v> ssl`
- `load-balancing haproxy service <v> rule <v> url-path end`
- `load-balancing haproxy service <v> rule <v> url-path exact`
- `load-balancing haproxy service <v> rule <v> wildcard-domain`
- `load-balancing haproxy service <v> ssl certificate`
- `load-balancing haproxy service <v> tcp-request inspect-delay`
- `load-balancing haproxy service <v> timeout client`
- `load-balancing haproxy timeout check`
- `load-balancing haproxy timeout client`
- `load-balancing haproxy timeout connect`
- `load-balancing haproxy timeout server`
- `load-balancing haproxy timeout tunnel`
- `load-balancing haproxy vrf`
- `load-balancing wan enable-local-traffic`
- `load-balancing wan flush-connections`
- `load-balancing wan hook`
- `load-balancing wan interface-health <v> success-count`
- `load-balancing wan interface-health <v> test <v> resp-time`
- `load-balancing wan interface-health <v> test <v> test-script`
- `load-balancing wan only-default-route`
- `load-balancing wan rule <v> destination address`
- `load-balancing wan rule <v> destination group address-group`
- `load-balancing wan rule <v> destination group domain-group`
- `load-balancing wan rule <v> destination group network-group`
- `load-balancing wan rule <v> destination group port-group`
- `load-balancing wan rule <v> limit burst`
- `load-balancing wan rule <v> limit period`
- `load-balancing wan rule <v> limit rate`
- `load-balancing wan rule <v> limit threshold`
- `load-balancing wan rule <v> per-packet-balancing`
- `load-balancing wan rule <v> source address`
- `load-balancing wan rule <v> source group address-group`
- `load-balancing wan rule <v> source group domain-group`
- `load-balancing wan rule <v> source group network-group`
- `load-balancing wan rule <v> source group port-group`
- `load-balancing wan rule <v> source port`

</details>

<details>

<summary>QoS: 268 never tested</summary>

- `qos policy cake <v> ack-filter aggressive`
- `qos policy cake <v> description`
- `qos policy cake <v> flow-isolation`
- `qos policy cake <v> flow-isolation-nat`
- `qos policy cake <v> no-split-gso`
- `qos policy cake <v> rtt`
- `qos policy drop-tail <v> description`
- `qos policy fair-queue <v> description`
- `qos policy fq-codel <v>`
- `qos policy fq-codel <v> codel-quantum`
- `qos policy fq-codel <v> description`
- `qos policy fq-codel <v> flows`
- `qos policy fq-codel <v> interval`
- `qos policy fq-codel <v> queue-limit`
- `qos policy fq-codel <v> target`
- `qos policy limiter <v> class <v>`
- `qos policy limiter <v> class <v> bandwidth`
- `qos policy limiter <v> class <v> burst`
- `qos policy limiter <v> class <v> description`
- `qos policy limiter <v> class <v> exceed`
- `qos policy limiter <v> class <v> match <v>`
- `qos policy limiter <v> class <v> match <v> description`
- `qos policy limiter <v> class <v> match <v> ether destination`
- `qos policy limiter <v> class <v> match <v> ether protocol`
- `qos policy limiter <v> class <v> match <v> ether source`
- `qos policy limiter <v> class <v> match <v> interface`
- `qos policy limiter <v> class <v> match <v> ip destination address`
- `qos policy limiter <v> class <v> match <v> ip destination port`
- `qos policy limiter <v> class <v> match <v> ip dscp`
- `qos policy limiter <v> class <v> match <v> ip max-length`
- `qos policy limiter <v> class <v> match <v> ip protocol`
- `qos policy limiter <v> class <v> match <v> ip source address`
- `qos policy limiter <v> class <v> match <v> ip source port`
- `qos policy limiter <v> class <v> match <v> ip tcp ack`
- `qos policy limiter <v> class <v> match <v> ip tcp syn`
- `qos policy limiter <v> class <v> match <v> ipv6 destination address`
- `qos policy limiter <v> class <v> match <v> ipv6 destination port`
- `qos policy limiter <v> class <v> match <v> ipv6 dscp`
- `qos policy limiter <v> class <v> match <v> ipv6 max-length`
- `qos policy limiter <v> class <v> match <v> ipv6 protocol`
- `qos policy limiter <v> class <v> match <v> ipv6 source address`
- `qos policy limiter <v> class <v> match <v> ipv6 source port`
- `qos policy limiter <v> class <v> match <v> ipv6 tcp ack`
- `qos policy limiter <v> class <v> match <v> ipv6 tcp syn`
- `qos policy limiter <v> class <v> match <v> mark`
- `qos policy limiter <v> class <v> match <v> vif`
- `qos policy limiter <v> class <v> match-group`
- `qos policy limiter <v> class <v> mtu`
- `qos policy limiter <v> class <v> not-exceed`
- `qos policy limiter <v> class <v> priority`
- `qos policy limiter <v> default burst`
- `qos policy limiter <v> default exceed`
- `qos policy limiter <v> default mtu`
- `qos policy limiter <v> default not-exceed`
- `qos policy limiter <v> description`
- `qos policy network-emulator <v> description`
- `qos policy network-emulator <v> queue-limit`
- `qos policy priority-queue <v>`
- `qos policy priority-queue <v> class <v>`
- `qos policy priority-queue <v> class <v> codel-quantum`
- `qos policy priority-queue <v> class <v> description`
- `qos policy priority-queue <v> class <v> flows`
- `qos policy priority-queue <v> class <v> interval`
- `qos policy priority-queue <v> class <v> match <v>`
- `qos policy priority-queue <v> class <v> match <v> description`
- `qos policy priority-queue <v> class <v> match <v> ether destination`
- `qos policy priority-queue <v> class <v> match <v> ether protocol`
- `qos policy priority-queue <v> class <v> match <v> ether source`
- `qos policy priority-queue <v> class <v> match <v> interface`
- `qos policy priority-queue <v> class <v> match <v> ip destination address`
- `qos policy priority-queue <v> class <v> match <v> ip destination port`
- `qos policy priority-queue <v> class <v> match <v> ip dscp`
- `qos policy priority-queue <v> class <v> match <v> ip max-length`
- `qos policy priority-queue <v> class <v> match <v> ip protocol`
- `qos policy priority-queue <v> class <v> match <v> ip source address`
- `qos policy priority-queue <v> class <v> match <v> ip source port`
- `qos policy priority-queue <v> class <v> match <v> ip tcp ack`
- `qos policy priority-queue <v> class <v> match <v> ip tcp syn`
- `qos policy priority-queue <v> class <v> match <v> ipv6 destination address`
- `qos policy priority-queue <v> class <v> match <v> ipv6 destination port`
- `qos policy priority-queue <v> class <v> match <v> ipv6 dscp`
- `qos policy priority-queue <v> class <v> match <v> ipv6 max-length`
- `qos policy priority-queue <v> class <v> match <v> ipv6 protocol`
- `qos policy priority-queue <v> class <v> match <v> ipv6 source address`
- `qos policy priority-queue <v> class <v> match <v> ipv6 source port`
- `qos policy priority-queue <v> class <v> match <v> ipv6 tcp ack`
- `qos policy priority-queue <v> class <v> match <v> ipv6 tcp syn`
- `qos policy priority-queue <v> class <v> match <v> mark`
- `qos policy priority-queue <v> class <v> match <v> vif`
- `qos policy priority-queue <v> class <v> match-group`
- `qos policy priority-queue <v> class <v> queue-limit`
- `qos policy priority-queue <v> class <v> queue-type`
- `qos policy priority-queue <v> class <v> target`
- `qos policy priority-queue <v> default codel-quantum`
- `qos policy priority-queue <v> default flows`
- `qos policy priority-queue <v> default interval`
- `qos policy priority-queue <v> default queue-limit`
- `qos policy priority-queue <v> default queue-type`
- `qos policy priority-queue <v> default target`
- `qos policy priority-queue <v> description`
- `qos policy random-detect <v> description`
- `qos policy random-detect <v> precedence <v> average-packet`
- `qos policy random-detect <v> precedence <v> mark-probability`
- `qos policy rate-control <v>`
- `qos policy rate-control <v> bandwidth`
- `qos policy rate-control <v> burst`
- `qos policy rate-control <v> description`
- `qos policy rate-control <v> latency`
- `qos policy round-robin <v>`
- `qos policy round-robin <v> class <v>`
- `qos policy round-robin <v> class <v> codel-quantum`
- `qos policy round-robin <v> class <v> description`
- `qos policy round-robin <v> class <v> flows`
- `qos policy round-robin <v> class <v> interval`
- `qos policy round-robin <v> class <v> match <v>`
- `qos policy round-robin <v> class <v> match <v> description`
- `qos policy round-robin <v> class <v> match <v> ether destination`
- `qos policy round-robin <v> class <v> match <v> ether protocol`
- `qos policy round-robin <v> class <v> match <v> ether source`
- `qos policy round-robin <v> class <v> match <v> interface`
- `qos policy round-robin <v> class <v> match <v> ip destination address`
- `qos policy round-robin <v> class <v> match <v> ip destination port`
- `qos policy round-robin <v> class <v> match <v> ip dscp`
- `qos policy round-robin <v> class <v> match <v> ip max-length`
- `qos policy round-robin <v> class <v> match <v> ip protocol`
- `qos policy round-robin <v> class <v> match <v> ip source address`
- `qos policy round-robin <v> class <v> match <v> ip source port`
- `qos policy round-robin <v> class <v> match <v> ip tcp ack`
- `qos policy round-robin <v> class <v> match <v> ip tcp syn`
- `qos policy round-robin <v> class <v> match <v> ipv6 destination address`
- `qos policy round-robin <v> class <v> match <v> ipv6 destination port`
- `qos policy round-robin <v> class <v> match <v> ipv6 dscp`
- `qos policy round-robin <v> class <v> match <v> ipv6 max-length`
- `qos policy round-robin <v> class <v> match <v> ipv6 protocol`
- `qos policy round-robin <v> class <v> match <v> ipv6 source address`
- `qos policy round-robin <v> class <v> match <v> ipv6 source port`
- `qos policy round-robin <v> class <v> match <v> ipv6 tcp ack`
- `qos policy round-robin <v> class <v> match <v> ipv6 tcp syn`
- `qos policy round-robin <v> class <v> match <v> mark`
- `qos policy round-robin <v> class <v> match <v> vif`
- `qos policy round-robin <v> class <v> match-group`
- `qos policy round-robin <v> class <v> quantum`
- `qos policy round-robin <v> class <v> queue-limit`
- `qos policy round-robin <v> class <v> queue-type`
- `qos policy round-robin <v> class <v> target`
- `qos policy round-robin <v> default codel-quantum`
- `qos policy round-robin <v> default flows`
- `qos policy round-robin <v> default interval`
- `qos policy round-robin <v> default queue-limit`
- `qos policy round-robin <v> default queue-type`
- `qos policy round-robin <v> default target`
- `qos policy round-robin <v> description`
- `qos policy shaper <v> class <v> average-packet`
- `qos policy shaper <v> class <v> burst`
- `qos policy shaper <v> class <v> codel-quantum`
- `qos policy shaper <v> class <v> description`
- `qos policy shaper <v> class <v> flows`
- `qos policy shaper <v> class <v> interval`
- `qos policy shaper <v> class <v> mark-probability`
- `qos policy shaper <v> class <v> match <v> description`
- `qos policy shaper <v> class <v> match <v> ether destination`
- `qos policy shaper <v> class <v> match <v> ether source`
- `qos policy shaper <v> class <v> match <v> interface`
- `qos policy shaper <v> class <v> match <v> ip destination address`
- `qos policy shaper <v> class <v> match <v> ip dscp`
- `qos policy shaper <v> class <v> match <v> ip max-length`
- `qos policy shaper <v> class <v> match <v> ip protocol`
- `qos policy shaper <v> class <v> match <v> ip source address`
- `qos policy shaper <v> class <v> match <v> ip source port`
- `qos policy shaper <v> class <v> match <v> ip tcp ack`
- `qos policy shaper <v> class <v> match <v> ip tcp syn`
- `qos policy shaper <v> class <v> match <v> ipv6 destination address`
- `qos policy shaper <v> class <v> match <v> ipv6 destination port`
- `qos policy shaper <v> class <v> match <v> ipv6 dscp`
- `qos policy shaper <v> class <v> match <v> ipv6 max-length`
- `qos policy shaper <v> class <v> match <v> ipv6 source address`
- `qos policy shaper <v> class <v> match <v> ipv6 source port`
- `qos policy shaper <v> class <v> match <v> ipv6 tcp ack`
- `qos policy shaper <v> class <v> match <v> mark`
- `qos policy shaper <v> class <v> match <v> vif`
- `qos policy shaper <v> class <v> minimum-threshold`
- `qos policy shaper <v> class <v> priority`
- `qos policy shaper <v> class <v> queue-limit`
- `qos policy shaper <v> class <v> target`
- `qos policy shaper <v> default average-packet`
- `qos policy shaper <v> default burst`
- `qos policy shaper <v> default ceiling`
- `qos policy shaper <v> default codel-quantum`
- `qos policy shaper <v> default flows`
- `qos policy shaper <v> default interval`
- `qos policy shaper <v> default mark-probability`
- `qos policy shaper <v> default maximum-threshold`
- `qos policy shaper <v> default minimum-threshold`
- `qos policy shaper <v> default priority`
- `qos policy shaper <v> default queue-limit`
- `qos policy shaper <v> default queue-type`
- `qos policy shaper <v> default set-dscp`
- `qos policy shaper <v> default target`
- `qos policy shaper-hfsc <v> bandwidth`
- `qos policy shaper-hfsc <v> class <v>`
- `qos policy shaper-hfsc <v> class <v> description`
- `qos policy shaper-hfsc <v> class <v> linkshare d`
- `qos policy shaper-hfsc <v> class <v> linkshare m1`
- `qos policy shaper-hfsc <v> class <v> linkshare m2`
- `qos policy shaper-hfsc <v> class <v> match <v>`
- `qos policy shaper-hfsc <v> class <v> match <v> description`
- `qos policy shaper-hfsc <v> class <v> match <v> ether destination`
- `qos policy shaper-hfsc <v> class <v> match <v> ether protocol`
- `qos policy shaper-hfsc <v> class <v> match <v> ether source`
- `qos policy shaper-hfsc <v> class <v> match <v> interface`
- `qos policy shaper-hfsc <v> class <v> match <v> ip destination address`
- `qos policy shaper-hfsc <v> class <v> match <v> ip destination port`
- `qos policy shaper-hfsc <v> class <v> match <v> ip dscp`
- `qos policy shaper-hfsc <v> class <v> match <v> ip max-length`
- `qos policy shaper-hfsc <v> class <v> match <v> ip protocol`
- `qos policy shaper-hfsc <v> class <v> match <v> ip source address`
- `qos policy shaper-hfsc <v> class <v> match <v> ip source port`
- `qos policy shaper-hfsc <v> class <v> match <v> ip tcp ack`
- `qos policy shaper-hfsc <v> class <v> match <v> ip tcp syn`
- `qos policy shaper-hfsc <v> class <v> match <v> ipv6 destination address`
- `qos policy shaper-hfsc <v> class <v> match <v> ipv6 destination port`
- `qos policy shaper-hfsc <v> class <v> match <v> ipv6 dscp`
- `qos policy shaper-hfsc <v> class <v> match <v> ipv6 max-length`
- `qos policy shaper-hfsc <v> class <v> match <v> ipv6 protocol`
- `qos policy shaper-hfsc <v> class <v> match <v> ipv6 source address`
- `qos policy shaper-hfsc <v> class <v> match <v> ipv6 source port`
- `qos policy shaper-hfsc <v> class <v> match <v> ipv6 tcp ack`
- `qos policy shaper-hfsc <v> class <v> match <v> ipv6 tcp syn`
- `qos policy shaper-hfsc <v> class <v> match <v> mark`
- `qos policy shaper-hfsc <v> class <v> match <v> vif`
- `qos policy shaper-hfsc <v> class <v> match-group`
- `qos policy shaper-hfsc <v> class <v> realtime d`
- `qos policy shaper-hfsc <v> class <v> realtime m1`
- `qos policy shaper-hfsc <v> class <v> realtime m2`
- `qos policy shaper-hfsc <v> class <v> upperlimit d`
- `qos policy shaper-hfsc <v> class <v> upperlimit m1`
- `qos policy shaper-hfsc <v> class <v> upperlimit m2`
- `qos policy shaper-hfsc <v> default linkshare d`
- `qos policy shaper-hfsc <v> default linkshare m1`
- `qos policy shaper-hfsc <v> default realtime d`
- `qos policy shaper-hfsc <v> default realtime m1`
- `qos policy shaper-hfsc <v> default realtime m2`
- `qos policy shaper-hfsc <v> default upperlimit d`
- `qos policy shaper-hfsc <v> default upperlimit m1`
- `qos policy shaper-hfsc <v> default upperlimit m2`
- `qos policy shaper-hfsc <v> description`
- `qos traffic-match-group <v> description`
- `qos traffic-match-group <v> match <v> description`
- `qos traffic-match-group <v> match <v> ip destination address`
- `qos traffic-match-group <v> match <v> ip destination port`
- `qos traffic-match-group <v> match <v> ip max-length`
- `qos traffic-match-group <v> match <v> ip protocol`
- `qos traffic-match-group <v> match <v> ip source address`
- `qos traffic-match-group <v> match <v> ip source port`
- `qos traffic-match-group <v> match <v> ip tcp ack`
- `qos traffic-match-group <v> match <v> ip tcp syn`
- `qos traffic-match-group <v> match <v> ipv6 destination address`
- `qos traffic-match-group <v> match <v> ipv6 destination port`
- `qos traffic-match-group <v> match <v> ipv6 dscp`
- `qos traffic-match-group <v> match <v> ipv6 max-length`
- `qos traffic-match-group <v> match <v> ipv6 protocol`
- `qos traffic-match-group <v> match <v> ipv6 source address`
- `qos traffic-match-group <v> match <v> ipv6 source port`
- `qos traffic-match-group <v> match <v> ipv6 tcp ack`
- `qos traffic-match-group <v> match <v> ipv6 tcp syn`
- `qos traffic-match-group <v> match <v> mark`
- `qos traffic-match-group <v> match <v> vif`
- `qos traffic-match-group <v> match-group`

</details>

<details>

<summary>High Availability: 54 never tested</summary>

- `high-availability disable`
- `high-availability virtual-server <v> protocol`
- `high-availability virtual-server <v> real-server <v> health-check script`
- `high-availability vrrp global-parameters garp master-delay`
- `high-availability vrrp global-parameters garp master-refresh`
- `high-availability vrrp global-parameters garp master-refresh-repeat`
- `high-availability vrrp global-parameters garp master-repeat`
- `high-availability vrrp global-parameters startup-delay`
- `high-availability vrrp global-parameters version`
- `high-availability vrrp group <v> address <v> interface`
- `high-availability vrrp group <v> advertise-interval`
- `high-availability vrrp group <v> description`
- `high-availability vrrp group <v> disable`
- `high-availability vrrp group <v> excluded-address <v>`
- `high-availability vrrp group <v> excluded-address <v> interface`
- `high-availability vrrp group <v> garp master-delay`
- `high-availability vrrp group <v> garp master-refresh-repeat`
- `high-availability vrrp group <v> garp master-repeat`
- `high-availability vrrp group <v> health-check failure-count`
- `high-availability vrrp group <v> health-check interval`
- `high-availability vrrp group <v> health-check script`
- `high-availability vrrp group <v> hello-source-address`
- `high-availability vrrp group <v> no-preempt`
- `high-availability vrrp group <v> peer-address`
- `high-availability vrrp group <v> preempt-delay`
- `high-availability vrrp group <v> rfc3768-compatibility`
- `high-availability vrrp group <v> track exclude-vrrp-interface`
- `high-availability vrrp group <v> track interface`
- `high-availability vrrp group <v> transition-script backup`
- `high-availability vrrp group <v> transition-script fault`
- `high-availability vrrp group <v> transition-script master`
- `high-availability vrrp group <v> transition-script stop`
- `high-availability vrrp snmp`
- `high-availability vrrp snmp trap`
- `high-availability vrrp sync-group <v> health-check failure-count`
- `high-availability vrrp sync-group <v> health-check interval`
- `high-availability vrrp sync-group <v> health-check ping`
- `high-availability vrrp sync-group <v> health-check script`
- `high-availability vrrp sync-group <v> health-check timeout`
- `high-availability vrrp sync-group <v> transition-script backup`
- `high-availability vrrp sync-group <v> transition-script fault`
- `high-availability vrrp sync-group <v> transition-script master`
- `high-availability vrrp sync-group <v> transition-script stop`
- `service conntrack-sync disable-external-cache`
- `service conntrack-sync disable-syslog`
- `service conntrack-sync event-listen-queue-size`
- `service conntrack-sync expect-sync`
- `service conntrack-sync ignore-address`
- `service conntrack-sync interface <v> port`
- `service conntrack-sync listen-address`
- `service conntrack-sync mcast-group`
- `service conntrack-sync purge-timeout`
- `service conntrack-sync startup-resync`
- `service conntrack-sync sync-queue-size`

</details>

<details>

<summary>Firewall: 196 never tested (1703 places)</summary>

- `firewall <v> default-action` (14 of 17 places)
- `firewall <v> default-jump-target` (2 of 3 places)
- `firewall <v> default-log` (14 of 15 places)
- `firewall <v> description` (15 of 17 places)
- `firewall <v> disable-conntrack` (5 of 6 places)
- `firewall <v> rule <v>` (7 of 17 places)
- `firewall <v> rule <v> action` (7 of 17 places)
- `firewall <v> rule <v> add-address-to-group destination-address address-group` (12 places)
- `firewall <v> rule <v> add-address-to-group destination-address timeout` (12 places)
- `firewall <v> rule <v> add-address-to-group source-address address-group` (10 of 12 places)
- `firewall <v> rule <v> add-address-to-group source-address timeout` (11 of 12 places)
- `firewall <v> rule <v> connection-mark` (11 of 12 places)
- `firewall <v> rule <v> connection-status nat` (11 of 12 places)
- `firewall <v> rule <v> conntrack-helper` (7 of 8 places)
- `firewall <v> rule <v> description` (7 of 17 places)
- `firewall <v> rule <v> destination address` (13 of 17 places)
- `firewall <v> rule <v> destination address-mask` (17 places)
- `firewall <v> rule <v> destination fqdn` (11 of 12 places)
- `firewall <v> rule <v> destination geoip asn` (12 places)
- `firewall <v> rule <v> destination geoip country-code` (12 places)
- `firewall <v> rule <v> destination geoip inverse-match` (12 places)
- `firewall <v> rule <v> destination group address-group` (12 places)
- `firewall <v> rule <v> destination group domain-group` (12 places)
- `firewall <v> rule <v> destination group dynamic-address-group` (10 places)
- `firewall <v> rule <v> destination group ipv4-address-group` (5 places)
- `firewall <v> rule <v> destination group ipv4-network-group` (5 places)
- `firewall <v> rule <v> destination group ipv6-address-group` (5 places)
- `firewall <v> rule <v> destination group ipv6-network-group` (5 places)
- `firewall <v> rule <v> destination group mac-group` (15 places)
- `firewall <v> rule <v> destination group network-group` (11 of 12 places)
- `firewall <v> rule <v> destination group port-group` (17 places)
- `firewall <v> rule <v> destination group remote-group` (8 places)
- `firewall <v> rule <v> destination mac-address` (14 of 15 places)
- `firewall <v> rule <v> destination mac-address-mask` (14 of 15 places)
- `firewall <v> rule <v> destination port` (16 of 17 places)
- `firewall <v> rule <v> disable` (16 of 17 places)
- `firewall <v> rule <v> dscp` (15 of 17 places)
- `firewall <v> rule <v> dscp-exclude` (16 of 17 places)
- `firewall <v> rule <v> ethernet-type` (4 of 5 places)
- `firewall <v> rule <v> fib lookup` (11 of 12 places)
- `firewall <v> rule <v> fib match route-type` (11 of 12 places)
- `firewall <v> rule <v> fragment match-frag` (15 places)
- `firewall <v> rule <v> fragment match-non-frag` (14 of 15 places)
- `firewall <v> rule <v> gre flags checksum unset` (7 of 8 places)
- `firewall <v> rule <v> gre flags key unset` (8 places)
- `firewall <v> rule <v> gre flags sequence unset` (8 places)
- `firewall <v> rule <v> gre inner-proto` (7 of 8 places)
- `firewall <v> rule <v> gre key` (7 of 8 places)
- `firewall <v> rule <v> gre version` (7 of 8 places)
- `firewall <v> rule <v> hop-limit eq` (10 of 11 places)
- `firewall <v> rule <v> hop-limit gt` (10 of 11 places)
- `firewall <v> rule <v> hop-limit lt` (10 of 11 places)
- `firewall <v> rule <v> icmp code` (10 of 11 places)
- `firewall <v> rule <v> icmp type` (10 of 11 places)
- `firewall <v> rule <v> icmp type-name` (11 places)
- `firewall <v> rule <v> icmpv6 code` (11 places)
- `firewall <v> rule <v> icmpv6 type` (10 of 11 places)
- `firewall <v> rule <v> icmpv6 type-name` (9 of 11 places)
- `firewall <v> rule <v> inbound-interface group` (11 of 12 places)
- `firewall <v> rule <v> inbound-interface name` (8 of 12 places)
- `firewall <v> rule <v> ipsec match-ipsec-in` (8 places)
- `firewall <v> rule <v> ipsec match-ipsec-out` (8 places)
- `firewall <v> rule <v> ipsec match-none-in` (7 of 8 places)
- `firewall <v> rule <v> ipsec match-none-out` (7 of 8 places)
- `firewall <v> rule <v> jump-target` (13 of 15 places)
- `firewall <v> rule <v> last-used` (16 of 17 places)
- `firewall <v> rule <v> limit burst` (16 of 17 places)
- `firewall <v> rule <v> limit rate` (16 of 17 places)
- `firewall <v> rule <v> log` (16 of 17 places)
- `firewall <v> rule <v> log-options group` (16 of 17 places)
- `firewall <v> rule <v> log-options level` (16 of 17 places)
- `firewall <v> rule <v> log-options queue-threshold` (16 of 17 places)
- `firewall <v> rule <v> log-options snapshot-length` (16 of 17 places)
- `firewall <v> rule <v> mark` (12 of 13 places)
- `firewall <v> rule <v> offload-target` (2 of 4 places)
- `firewall <v> rule <v> outbound-interface group` (11 places)
- `firewall <v> rule <v> outbound-interface name` (10 of 11 places)
- `firewall <v> rule <v> packet-length` (12 of 13 places)
- `firewall <v> rule <v> packet-length-exclude` (12 of 13 places)
- `firewall <v> rule <v> packet-type` (12 of 13 places)
- `firewall <v> rule <v> protocol` (15 of 17 places)
- `firewall <v> rule <v> queue` (16 of 17 places)
- `firewall <v> rule <v> queue-options` (16 of 17 places)
- `firewall <v> rule <v> recent count` (11 of 12 places)
- `firewall <v> rule <v> recent time` (11 of 12 places)
- `firewall <v> rule <v> set connection-mark` (7 of 8 places)
- `firewall <v> rule <v> set dscp` (12 of 13 places)
- `firewall <v> rule <v> set hop-limit` (7 of 8 places)
- `firewall <v> rule <v> set mark` (12 of 13 places)
- `firewall <v> rule <v> set tcp-mss` (12 of 13 places)
- `firewall <v> rule <v> set ttl` (7 of 8 places)
- `firewall <v> rule <v> source address` (16 of 17 places)
- `firewall <v> rule <v> source address-mask` (16 of 17 places)
- `firewall <v> rule <v> source fqdn` (12 places)
- `firewall <v> rule <v> source geoip asn` (11 of 12 places)
- `firewall <v> rule <v> source geoip country-code` (10 of 12 places)
- `firewall <v> rule <v> source geoip inverse-match` (11 of 12 places)
- `firewall <v> rule <v> source group address-group` (11 of 12 places)
- `firewall <v> rule <v> source group domain-group` (12 places)
- `firewall <v> rule <v> source group dynamic-address-group` (9 of 10 places)
- `firewall <v> rule <v> source group ipv4-address-group` (5 places)
- `firewall <v> rule <v> source group ipv4-network-group` (5 places)
- `firewall <v> rule <v> source group ipv6-address-group` (4 of 5 places)
- `firewall <v> rule <v> source group ipv6-network-group` (5 places)
- `firewall <v> rule <v> source group mac-group` (14 of 15 places)
- `firewall <v> rule <v> source group network-group` (12 places)
- `firewall <v> rule <v> source group port-group` (17 places)
- `firewall <v> rule <v> source group remote-group` (7 of 8 places)
- `firewall <v> rule <v> source mac-address` (15 places)
- `firewall <v> rule <v> source mac-address-mask` (15 places)
- `firewall <v> rule <v> source port` (17 places)
- `firewall <v> rule <v> state` (9 of 12 places)
- `firewall <v> rule <v> synproxy tcp mss` (5 of 6 places)
- `firewall <v> rule <v> synproxy tcp window-scale` (5 of 6 places)
- `firewall <v> rule <v> tcp flags ack` (17 places)
- `firewall <v> rule <v> tcp flags cwr` (17 places)
- `firewall <v> rule <v> tcp flags ecn` (17 places)
- `firewall <v> rule <v> tcp flags fin` (17 places)
- `firewall <v> rule <v> tcp flags not ack` (16 of 17 places)
- `firewall <v> rule <v> tcp flags not cwr` (17 places)
- `firewall <v> rule <v> tcp flags not ecn` (17 places)
- `firewall <v> rule <v> tcp flags not fin` (17 places)
- `firewall <v> rule <v> tcp flags not psh` (17 places)
- `firewall <v> rule <v> tcp flags not rst` (17 places)
- `firewall <v> rule <v> tcp flags not syn` (17 places)
- `firewall <v> rule <v> tcp flags not urg` (17 places)
- `firewall <v> rule <v> tcp flags psh` (17 places)
- `firewall <v> rule <v> tcp flags rst` (17 places)
- `firewall <v> rule <v> tcp flags syn` (16 of 17 places)
- `firewall <v> rule <v> tcp flags urg` (17 places)
- `firewall <v> rule <v> tcp mss` (16 of 17 places)
- `firewall <v> rule <v> time startdate` (16 of 17 places)
- `firewall <v> rule <v> time starttime` (17 places)
- `firewall <v> rule <v> time stopdate` (17 places)
- `firewall <v> rule <v> time stoptime` (16 of 17 places)
- `firewall <v> rule <v> time weekdays` (16 of 17 places)
- `firewall <v> rule <v> ttl eq` (11 places)
- `firewall <v> rule <v> ttl gt` (10 of 11 places)
- `firewall <v> rule <v> ttl lt` (10 of 11 places)
- `firewall <v> rule <v> vlan ethernet-type` (4 of 5 places)
- `firewall <v> rule <v> vlan id` (4 of 5 places)
- `firewall <v> rule <v> vlan priority` (4 of 5 places)
- `firewall flowtable <v> description`
- `firewall global-options all-ping`
- `firewall global-options apply-to-bridged-traffic ipv6`
- `firewall global-options broadcast-ping`
- `firewall global-options directed-broadcast`
- `firewall global-options geoip vrf`
- `firewall global-options ip-src-route`
- `firewall global-options ipv6-receive-redirects`
- `firewall global-options log-martians`
- `firewall global-options receive-redirects`
- `firewall global-options source-validation`
- `firewall global-options state-policy established action`
- `firewall global-options state-policy established log`
- `firewall global-options state-policy established log-level`
- `firewall global-options state-policy invalid action`
- `firewall global-options state-policy offload offload-target`
- `firewall global-options state-policy related log`
- `firewall global-options state-policy related log-level`
- `firewall global-options timeout icmp`
- `firewall global-options timeout other`
- `firewall global-options timeout tcp close`
- `firewall global-options timeout tcp close-wait`
- `firewall global-options timeout tcp fin-wait`
- `firewall global-options timeout tcp last-ack`
- `firewall global-options timeout tcp syn-recv`
- `firewall global-options timeout tcp syn-sent`
- `firewall global-options timeout tcp time-wait`
- `firewall global-options timeout udp stream`
- `firewall global-options twa-hazards-protection`
- `firewall group address-group <v> description`
- `firewall group address-group <v> include`
- `firewall group domain-group <v>`
- `firewall group domain-group <v> address`
- `firewall group domain-group <v> description`
- `firewall group dynamic-group ipv6-address-group <v> description`
- `firewall group interface-group <v> description`
- `firewall group interface-group <v> include`
- `firewall group ipv6-address-group <v> include`
- `firewall group ipv6-network-group <v>`
- `firewall group ipv6-network-group <v> description`
- `firewall group ipv6-network-group <v> include`
- `firewall group ipv6-network-group <v> network`
- `firewall group mac-group <v>`
- `firewall group mac-group <v> description`
- `firewall group mac-group <v> include`
- `firewall group mac-group <v> mac-address`
- `firewall group network-group <v> description`
- `firewall group port-group <v>`
- `firewall group port-group <v> description`
- `firewall group port-group <v> include`
- `firewall group port-group <v> port`
- `firewall zone <v> default-firewall name`
- `firewall zone <v> intra-zone-filtering firewall ipv6-name`
- `firewall zone <v> local-zone`

</details>

<details>

<summary>NAT: 66 never tested</summary>

- `nat destination rule <v> destination fqdn`
- `nat destination rule <v> destination group address-group`
- `nat destination rule <v> destination group domain-group`
- `nat destination rule <v> destination group mac-group`
- `nat destination rule <v> destination group network-group`
- `nat destination rule <v> destination group port-group`
- `nat destination rule <v> disable`
- `nat destination rule <v> log`
- `nat destination rule <v> source address`
- `nat destination rule <v> source fqdn`
- `nat destination rule <v> source group address-group`
- `nat destination rule <v> source group network-group`
- `nat destination rule <v> source group port-group`
- `nat destination rule <v> translation options address-mapping`
- `nat destination rule <v> translation options port-mapping`
- `nat destination rule <v> translation port`
- `nat source rule <v> destination group address-group`
- `nat source rule <v> destination group domain-group`
- `nat source rule <v> destination group mac-group`
- `nat source rule <v> destination group network-group`
- `nat source rule <v> destination group port-group`
- `nat source rule <v> destination port`
- `nat source rule <v> exclude`
- `nat source rule <v> load-balance backend <v>`
- `nat source rule <v> load-balance backend <v> weight`
- `nat source rule <v> load-balance hash`
- `nat source rule <v> log`
- `nat source rule <v> outbound-interface group`
- `nat source rule <v> packet-type`
- `nat source rule <v> protocol`
- `nat source rule <v> source fqdn`
- `nat source rule <v> source group address-group`
- `nat source rule <v> source group domain-group`
- `nat source rule <v> source group mac-group`
- `nat source rule <v> source group network-group`
- `nat source rule <v> source group port-group`
- `nat source rule <v> source port`
- `nat source rule <v> translation port`
- `nat static rule <v> log`
- `nat64 source rule <v> disable`
- `nat64 source rule <v> translation pool <v> protocol icmp`
- `nat64 source rule <v> translation pool <v> protocol udp`
- `nat66 destination rule <v> destination group address-group`
- `nat66 destination rule <v> destination group domain-group`
- `nat66 destination rule <v> destination group mac-group`
- `nat66 destination rule <v> destination group network-group`
- `nat66 destination rule <v> destination group port-group`
- `nat66 destination rule <v> disable`
- `nat66 destination rule <v> log`
- `nat66 destination rule <v> source address`
- `nat66 destination rule <v> source group address-group`
- `nat66 destination rule <v> source group domain-group`
- `nat66 destination rule <v> source group mac-group`
- `nat66 destination rule <v> source group network-group`
- `nat66 destination rule <v> source group port-group`
- `nat66 destination rule <v> source port`
- `nat66 source rule <v> destination group address-group`
- `nat66 source rule <v> destination group domain-group`
- `nat66 source rule <v> destination port`
- `nat66 source rule <v> disable`
- `nat66 source rule <v> exclude`
- `nat66 source rule <v> source group address-group`
- `nat66 source rule <v> source group mac-group`
- `nat66 source rule <v> source group network-group`
- `nat66 source rule <v> source group port-group`
- `nat66 source rule <v> source port`

</details>

<details>

<summary>VPN: 283 never tested</summary>

- `vpn ipsec authentication ppk <v> secret-type`
- `vpn ipsec authentication psk <v> secret-type`
- `vpn ipsec disable-uniqreqids`
- `vpn ipsec esp-group <v> compression`
- `vpn ipsec esp-group <v> disable-rekey`
- `vpn ipsec esp-group <v> life-bytes`
- `vpn ipsec esp-group <v> life-packets`
- `vpn ipsec esp-group <v> lifetime`
- `vpn ipsec esp-group <v> proposal <v> esn`
- `vpn ipsec ike-group <v> close-action`
- `vpn ipsec ike-group <v> dead-peer-detection action`
- `vpn ipsec ike-group <v> dead-peer-detection interval`
- `vpn ipsec ike-group <v> dead-peer-detection timeout`
- `vpn ipsec ike-group <v> disable-mobike`
- `vpn ipsec ike-group <v> ikev2-reauth`
- `vpn ipsec ike-group <v> lifetime`
- `vpn ipsec ike-group <v> mode`
- `vpn ipsec ike-group <v> proposal <v> esn`
- `vpn ipsec ike-group <v> proposal <v> prf`
- `vpn ipsec options disable-route-autoinstall`
- `vpn ipsec options flexvpn`
- `vpn ipsec options interface`
- `vpn ipsec options retransmission attempts`
- `vpn ipsec options retransmission base`
- `vpn ipsec options retransmission timeout`
- `vpn ipsec options virtual-ip`
- `vpn ipsec profile <v> disable`
- `vpn ipsec remote-access connection <v> authentication client-mode`
- `vpn ipsec remote-access connection <v> authentication eap-id`
- `vpn ipsec remote-access connection <v> authentication local-users username <v> disable`
- `vpn ipsec remote-access connection <v> authentication ppk required`
- `vpn ipsec remote-access connection <v> authentication x509 passphrase`
- `vpn ipsec remote-access connection <v> description`
- `vpn ipsec remote-access connection <v> disable`
- `vpn ipsec remote-access connection <v> timeout`
- `vpn ipsec remote-access connection <v> unique`
- `vpn ipsec remote-access pool <v> range start`
- `vpn ipsec remote-access pool <v> range stop`
- `vpn ipsec remote-access radius nas-identifier`
- `vpn ipsec remote-access radius server <v>`
- `vpn ipsec remote-access radius server <v> disable`
- `vpn ipsec remote-access radius server <v> disable-accounting`
- `vpn ipsec remote-access radius server <v> key`
- `vpn ipsec remote-access radius server <v> port`
- `vpn ipsec remote-access radius timeout`
- `vpn ipsec site-to-site peer <v> authentication local-id`
- `vpn ipsec site-to-site peer <v> authentication ppk required`
- `vpn ipsec site-to-site peer <v> authentication remote-id`
- `vpn ipsec site-to-site peer <v> authentication rsa passphrase`
- `vpn ipsec site-to-site peer <v> authentication use-x509-id`
- `vpn ipsec site-to-site peer <v> authentication x509 passphrase`
- `vpn ipsec site-to-site peer <v> force-udp-encapsulation`
- `vpn ipsec site-to-site peer <v> ikev2-reauth`
- `vpn ipsec site-to-site peer <v> replay-window`
- `vpn ipsec site-to-site peer <v> tunnel <v> disable`
- `vpn ipsec site-to-site peer <v> tunnel <v> local port`
- `vpn ipsec site-to-site peer <v> tunnel <v> priority`
- `vpn ipsec site-to-site peer <v> tunnel <v> protocol`
- `vpn ipsec site-to-site peer <v> virtual-address`
- `vpn ipsec site-to-site peer <v> vti bind`
- `vpn ipsec site-to-site peer <v> vti esp-group`
- `vpn ipsec site-to-site peer <v> vti traffic-selector local prefix`
- `vpn ipsec site-to-site peer <v> vti traffic-selector remote prefix`
- `vpn l2tp remote-access authentication local-users username <v> disable`
- `vpn l2tp remote-access authentication mode`
- `vpn l2tp remote-access authentication radius accounting-interim-interval`
- `vpn l2tp remote-access authentication radius nas-identifier`
- `vpn l2tp remote-access authentication radius server <v> disable`
- `vpn l2tp remote-access authentication radius server <v> disable-accounting`
- `vpn l2tp remote-access authentication radius server <v> port`
- `vpn l2tp remote-access authentication radius timeout`
- `vpn l2tp remote-access description`
- `vpn l2tp remote-access extended-scripts on-change`
- `vpn l2tp remote-access extended-scripts on-down`
- `vpn l2tp remote-access extended-scripts on-pre-up`
- `vpn l2tp remote-access extended-scripts on-up`
- `vpn l2tp remote-access ipsec-settings authentication x509 passphrase`
- `vpn l2tp remote-access ipsec-settings ike-lifetime`
- `vpn l2tp remote-access ipsec-settings lifetime`
- `vpn l2tp remote-access limits burst`
- `vpn l2tp remote-access limits timeout`
- `vpn l2tp remote-access lns host-name`
- `vpn l2tp remote-access lns shared-secret`
- `vpn l2tp remote-access log level`
- `vpn l2tp remote-access max-concurrent-sessions`
- `vpn l2tp remote-access mtu`
- `vpn l2tp remote-access name-server`
- `vpn l2tp remote-access ppp-options disable-ccp`
- `vpn l2tp remote-access ppp-options ipv4`
- `vpn l2tp remote-access ppp-options lcp-echo-failure`
- `vpn l2tp remote-access ppp-options lcp-echo-interval`
- `vpn l2tp remote-access ppp-options lcp-echo-timeout`
- `vpn l2tp remote-access ppp-options min-mtu`
- `vpn l2tp remote-access ppp-options mppe`
- `vpn l2tp remote-access ppp-options mru`
- `vpn l2tp remote-access shaper fwmark`
- `vpn l2tp remote-access snmp master-agent`
- `vpn l2tp remote-access thread-count`
- `vpn l2tp remote-access wins-server`
- `vpn openconnect accounting radius server <v> disable`
- `vpn openconnect authentication group`
- `vpn openconnect authentication identity-based-config default-config`
- `vpn openconnect authentication identity-based-config directory`
- `vpn openconnect authentication identity-based-config disable`
- `vpn openconnect authentication identity-based-config mode`
- `vpn openconnect authentication local-users username <v> disable`
- `vpn openconnect authentication local-users username <v> otp interval`
- `vpn openconnect authentication local-users username <v> otp key`
- `vpn openconnect authentication local-users username <v> otp otp-length`
- `vpn openconnect authentication local-users username <v> otp token-type`
- `vpn openconnect authentication mode certificate user-identifier-field`
- `vpn openconnect authentication radius server <v> disable`
- `vpn openconnect authentication radius server <v> port`
- `vpn openconnect authentication radius timeout`
- `vpn openconnect http-security-headers`
- `vpn openconnect listen-address`
- `vpn openconnect network-settings client-ipv6-pool mask`
- `vpn openconnect network-settings client-ipv6-pool prefix`
- `vpn openconnect network-settings name-server`
- `vpn openconnect network-settings split-dns`
- `vpn openconnect network-settings tunnel-all-dns`
- `vpn openconnect script connect`
- `vpn openconnect script disconnect`
- `vpn openconnect ssl ca-certificate`
- `vpn openconnect ssl passphrase`
- `vpn openconnect tls-version-min`
- `vpn pptp remote-access authentication local-users username <v>`
- `vpn pptp remote-access authentication local-users username <v> disable`
- `vpn pptp remote-access authentication local-users username <v> password`
- `vpn pptp remote-access authentication local-users username <v> rate-limit download`
- `vpn pptp remote-access authentication local-users username <v> rate-limit upload`
- `vpn pptp remote-access authentication local-users username <v> static-ip`
- `vpn pptp remote-access authentication mode`
- `vpn pptp remote-access authentication protocols`
- `vpn pptp remote-access authentication radius accounting-interim-interval`
- `vpn pptp remote-access authentication radius acct-interim-jitter`
- `vpn pptp remote-access authentication radius acct-timeout`
- `vpn pptp remote-access authentication radius dynamic-author key`
- `vpn pptp remote-access authentication radius dynamic-author port`
- `vpn pptp remote-access authentication radius dynamic-author server`
- `vpn pptp remote-access authentication radius max-try`
- `vpn pptp remote-access authentication radius message-authenticator include-access-request`
- `vpn pptp remote-access authentication radius message-authenticator require-access-response`
- `vpn pptp remote-access authentication radius nas-identifier`
- `vpn pptp remote-access authentication radius nas-ip-address`
- `vpn pptp remote-access authentication radius preallocate-vif`
- `vpn pptp remote-access authentication radius rate-limit attribute`
- `vpn pptp remote-access authentication radius rate-limit enable`
- `vpn pptp remote-access authentication radius rate-limit multiplier`
- `vpn pptp remote-access authentication radius rate-limit vendor`
- `vpn pptp remote-access authentication radius server <v>`
- `vpn pptp remote-access authentication radius server <v> acct-port`
- `vpn pptp remote-access authentication radius server <v> backup`
- `vpn pptp remote-access authentication radius server <v> disable`
- `vpn pptp remote-access authentication radius server <v> disable-accounting`
- `vpn pptp remote-access authentication radius server <v> fail-time`
- `vpn pptp remote-access authentication radius server <v> key`
- `vpn pptp remote-access authentication radius server <v> port`
- `vpn pptp remote-access authentication radius server <v> priority`
- `vpn pptp remote-access authentication radius source-address`
- `vpn pptp remote-access authentication radius timeout`
- `vpn pptp remote-access client-ip-pool <v>`
- `vpn pptp remote-access client-ip-pool <v> next-pool`
- `vpn pptp remote-access client-ip-pool <v> range`
- `vpn pptp remote-access client-ipv6-pool <v>`
- `vpn pptp remote-access client-ipv6-pool <v> delegate <v>`
- `vpn pptp remote-access client-ipv6-pool <v> delegate <v> delegation-prefix`
- `vpn pptp remote-access client-ipv6-pool <v> prefix <v>`
- `vpn pptp remote-access client-ipv6-pool <v> prefix <v> mask`
- `vpn pptp remote-access default-ipv6-pool`
- `vpn pptp remote-access default-pool`
- `vpn pptp remote-access description`
- `vpn pptp remote-access extended-scripts on-change`
- `vpn pptp remote-access extended-scripts on-down`
- `vpn pptp remote-access extended-scripts on-pre-up`
- `vpn pptp remote-access extended-scripts on-up`
- `vpn pptp remote-access gateway-address`
- `vpn pptp remote-access limits burst`
- `vpn pptp remote-access limits connection-limit`
- `vpn pptp remote-access limits timeout`
- `vpn pptp remote-access log level`
- `vpn pptp remote-access max-concurrent-sessions`
- `vpn pptp remote-access mtu`
- `vpn pptp remote-access name-server`
- `vpn pptp remote-access outside-address`
- `vpn pptp remote-access ppp-options disable-ccp`
- `vpn pptp remote-access ppp-options interface-cache`
- `vpn pptp remote-access ppp-options ipv4`
- `vpn pptp remote-access ppp-options ipv6`
- `vpn pptp remote-access ppp-options ipv6-accept-peer-interface-id`
- `vpn pptp remote-access ppp-options ipv6-interface-id`
- `vpn pptp remote-access ppp-options ipv6-peer-interface-id`
- `vpn pptp remote-access ppp-options ipv6-peer-interface-id-secret`
- `vpn pptp remote-access ppp-options lcp-echo-failure`
- `vpn pptp remote-access ppp-options lcp-echo-interval`
- `vpn pptp remote-access ppp-options lcp-echo-timeout`
- `vpn pptp remote-access ppp-options min-mtu`
- `vpn pptp remote-access ppp-options mppe`
- `vpn pptp remote-access ppp-options mru`
- `vpn pptp remote-access shaper fwmark`
- `vpn pptp remote-access snmp master-agent`
- `vpn pptp remote-access thread-count`
- `vpn pptp remote-access wins-server`
- `vpn sstp authentication local-users username <v>`
- `vpn sstp authentication local-users username <v> disable`
- `vpn sstp authentication local-users username <v> password`
- `vpn sstp authentication local-users username <v> rate-limit download`
- `vpn sstp authentication local-users username <v> rate-limit upload`
- `vpn sstp authentication local-users username <v> static-ip`
- `vpn sstp authentication mode`
- `vpn sstp authentication protocols`
- `vpn sstp authentication radius accounting-interim-interval`
- `vpn sstp authentication radius acct-interim-jitter`
- `vpn sstp authentication radius acct-timeout`
- `vpn sstp authentication radius dynamic-author key`
- `vpn sstp authentication radius dynamic-author port`
- `vpn sstp authentication radius dynamic-author server`
- `vpn sstp authentication radius max-try`
- `vpn sstp authentication radius message-authenticator include-access-request`
- `vpn sstp authentication radius message-authenticator require-access-response`
- `vpn sstp authentication radius nas-identifier`
- `vpn sstp authentication radius nas-ip-address`
- `vpn sstp authentication radius preallocate-vif`
- `vpn sstp authentication radius rate-limit attribute`
- `vpn sstp authentication radius rate-limit enable`
- `vpn sstp authentication radius rate-limit multiplier`
- `vpn sstp authentication radius rate-limit vendor`
- `vpn sstp authentication radius server <v>`
- `vpn sstp authentication radius server <v> acct-port`
- `vpn sstp authentication radius server <v> backup`
- `vpn sstp authentication radius server <v> disable`
- `vpn sstp authentication radius server <v> disable-accounting`
- `vpn sstp authentication radius server <v> fail-time`
- `vpn sstp authentication radius server <v> key`
- `vpn sstp authentication radius server <v> port`
- `vpn sstp authentication radius server <v> priority`
- `vpn sstp authentication radius source-address`
- `vpn sstp authentication radius timeout`
- `vpn sstp client-ip-pool <v>`
- `vpn sstp client-ip-pool <v> next-pool`
- `vpn sstp client-ip-pool <v> range`
- `vpn sstp client-ipv6-pool <v>`
- `vpn sstp client-ipv6-pool <v> delegate <v>`
- `vpn sstp client-ipv6-pool <v> delegate <v> delegation-prefix`
- `vpn sstp client-ipv6-pool <v> prefix <v>`
- `vpn sstp client-ipv6-pool <v> prefix <v> mask`
- `vpn sstp default-ipv6-pool`
- `vpn sstp default-pool`
- `vpn sstp description`
- `vpn sstp extended-scripts on-change`
- `vpn sstp extended-scripts on-down`
- `vpn sstp extended-scripts on-pre-up`
- `vpn sstp extended-scripts on-up`
- `vpn sstp gateway-address`
- `vpn sstp host-name`
- `vpn sstp limits burst`
- `vpn sstp limits connection-limit`
- `vpn sstp limits timeout`
- `vpn sstp log level`
- `vpn sstp max-concurrent-sessions`
- `vpn sstp mtu`
- `vpn sstp name-server`
- `vpn sstp port`
- `vpn sstp ppp-options disable-ccp`
- `vpn sstp ppp-options interface-cache`
- `vpn sstp ppp-options ipv4`
- `vpn sstp ppp-options ipv6`
- `vpn sstp ppp-options ipv6-accept-peer-interface-id`
- `vpn sstp ppp-options ipv6-interface-id`
- `vpn sstp ppp-options ipv6-peer-interface-id`
- `vpn sstp ppp-options ipv6-peer-interface-id-secret`
- `vpn sstp ppp-options lcp-echo-failure`
- `vpn sstp ppp-options lcp-echo-interval`
- `vpn sstp ppp-options lcp-echo-timeout`
- `vpn sstp ppp-options min-mtu`
- `vpn sstp ppp-options mppe`
- `vpn sstp ppp-options mru`
- `vpn sstp shaper fwmark`
- `vpn sstp snmp master-agent`
- `vpn sstp ssl ca-certificate`
- `vpn sstp ssl certificate`
- `vpn sstp thread-count`
- `vpn sstp wins-server`

</details>

<details>

<summary>Policy: 165 never tested</summary>

- `policy as-path-list <v> description`
- `policy as-path-list <v> rule <v> description`
- `policy community-list <v> description`
- `policy community-list <v> rule <v> description`
- `policy extcommunity-list <v>`
- `policy extcommunity-list <v> description`
- `policy extcommunity-list <v> rule <v>`
- `policy extcommunity-list <v> rule <v> action`
- `policy extcommunity-list <v> rule <v> description`
- `policy extcommunity-list <v> rule <v> regex`
- `policy large-community-list <v>`
- `policy large-community-list <v> description`
- `policy large-community-list <v> rule <v>`
- `policy large-community-list <v> rule <v> action`
- `policy large-community-list <v> rule <v> description`
- `policy large-community-list <v> rule <v> regex`
- `policy local-route rule <v> destination port`
- `policy local-route rule <v> fwmark`
- `policy local-route rule <v> inbound-interface`
- `policy local-route6 rule <v> destination port`
- `policy local-route6 rule <v> fwmark`
- `policy local-route6 rule <v> protocol`
- `policy local-route6 rule <v> set table`
- `policy local-route6 rule <v> source address`
- `policy local-route6 rule <v> source port`
- `policy prefix-list <v> rule <v> description`
- `policy prefix-list6 <v>`
- `policy prefix-list6 <v> description`
- `policy prefix-list6 <v> rule <v>`
- `policy prefix-list6 <v> rule <v> action`
- `policy prefix-list6 <v> rule <v> description`
- `policy prefix-list6 <v> rule <v> ge`
- `policy prefix-list6 <v> rule <v> le`
- `policy prefix-list6 <v> rule <v> prefix`
- `policy route <v> rule <v> destination geoip asn`
- `policy route <v> rule <v> destination geoip inverse-match`
- `policy route <v> rule <v> destination group address-group`
- `policy route <v> rule <v> destination group domain-group`
- `policy route <v> rule <v> destination group mac-group`
- `policy route <v> rule <v> destination group network-group`
- `policy route <v> rule <v> destination group port-group`
- `policy route <v> rule <v> destination port`
- `policy route <v> rule <v> disable`
- `policy route <v> rule <v> fragment match-frag`
- `policy route <v> rule <v> icmp code`
- `policy route <v> rule <v> icmp type`
- `policy route <v> rule <v> ipsec match-ipsec-in`
- `policy route <v> rule <v> ipsec match-ipsec-out`
- `policy route <v> rule <v> ipsec match-none-out`
- `policy route <v> rule <v> set vrf`
- `policy route <v> rule <v> source address`
- `policy route <v> rule <v> source geoip asn`
- `policy route <v> rule <v> source geoip country-code`
- `policy route <v> rule <v> source geoip inverse-match`
- `policy route <v> rule <v> source group domain-group`
- `policy route <v> rule <v> source group mac-group`
- `policy route <v> rule <v> source group network-group`
- `policy route <v> rule <v> source group port-group`
- `policy route <v> rule <v> tcp flags ack`
- `policy route <v> rule <v> tcp flags cwr`
- `policy route <v> rule <v> tcp flags ecn`
- `policy route <v> rule <v> tcp flags fin`
- `policy route <v> rule <v> tcp flags not cwr`
- `policy route <v> rule <v> tcp flags not ecn`
- `policy route <v> rule <v> tcp flags not fin`
- `policy route <v> rule <v> tcp flags not psh`
- `policy route <v> rule <v> tcp flags not rst`
- `policy route <v> rule <v> tcp flags not syn`
- `policy route <v> rule <v> tcp flags not urg`
- `policy route <v> rule <v> tcp flags psh`
- `policy route <v> rule <v> tcp flags rst`
- `policy route <v> rule <v> tcp flags urg`
- `policy route <v> rule <v> time startdate`
- `policy route <v> rule <v> time stoptime`
- `policy route <v> rule <v> ttl eq`
- `policy route-map <v> description`
- `policy route-map <v> rule <v> call`
- `policy route-map <v> rule <v> match as-path`
- `policy route-map <v> rule <v> match community exact-match`
- `policy route-map <v> rule <v> match ipv6 address prefix-list`
- `policy route-map <v> rule <v> match local-preference`
- `policy route-map <v> rule <v> match metric`
- `policy route-map <v> rule <v> match protocol`
- `policy route-map <v> rule <v> match tag`
- `policy route-map <v> rule <v> on-match goto`
- `policy route-map <v> rule <v> set as-path exclude`
- `policy route-map <v> rule <v> set as-path prepend`
- `policy route-map <v> rule <v> set community delete`
- `policy route-map <v> rule <v> set community none`
- `policy route-map <v> rule <v> set community replace`
- `policy route-map <v> rule <v> set local-preference`
- `policy route-map <v> rule <v> set origin`
- `policy route-map <v> rule <v> set tag`
- `policy route-map <v> rule <v> set weight`
- `policy route6 <v> default-log`
- `policy route6 <v> description`
- `policy route6 <v> rule <v> action`
- `policy route6 <v> rule <v> connection-mark`
- `policy route6 <v> rule <v> destination address`
- `policy route6 <v> rule <v> destination geoip asn`
- `policy route6 <v> rule <v> destination geoip country-code`
- `policy route6 <v> rule <v> destination geoip inverse-match`
- `policy route6 <v> rule <v> destination group address-group`
- `policy route6 <v> rule <v> destination group domain-group`
- `policy route6 <v> rule <v> destination group mac-group`
- `policy route6 <v> rule <v> destination group network-group`
- `policy route6 <v> rule <v> destination group port-group`
- `policy route6 <v> rule <v> destination port`
- `policy route6 <v> rule <v> disable`
- `policy route6 <v> rule <v> dscp`
- `policy route6 <v> rule <v> dscp-exclude`
- `policy route6 <v> rule <v> fragment match-frag`
- `policy route6 <v> rule <v> fragment match-non-frag`
- `policy route6 <v> rule <v> hop-limit gt`
- `policy route6 <v> rule <v> hop-limit lt`
- `policy route6 <v> rule <v> ipsec match-ipsec-in`
- `policy route6 <v> rule <v> ipsec match-ipsec-out`
- `policy route6 <v> rule <v> ipsec match-none-in`
- `policy route6 <v> rule <v> ipsec match-none-out`
- `policy route6 <v> rule <v> limit burst`
- `policy route6 <v> rule <v> limit rate`
- `policy route6 <v> rule <v> log`
- `policy route6 <v> rule <v> mark`
- `policy route6 <v> rule <v> packet-length`
- `policy route6 <v> rule <v> packet-length-exclude`
- `policy route6 <v> rule <v> packet-type`
- `policy route6 <v> rule <v> set connection-mark`
- `policy route6 <v> rule <v> set dscp`
- `policy route6 <v> rule <v> set mark`
- `policy route6 <v> rule <v> set table`
- `policy route6 <v> rule <v> set tcp-mss`
- `policy route6 <v> rule <v> source address`
- `policy route6 <v> rule <v> source geoip asn`
- `policy route6 <v> rule <v> source geoip country-code`
- `policy route6 <v> rule <v> source geoip inverse-match`
- `policy route6 <v> rule <v> source group address-group`
- `policy route6 <v> rule <v> source group domain-group`
- `policy route6 <v> rule <v> source group mac-group`
- `policy route6 <v> rule <v> source group network-group`
- `policy route6 <v> rule <v> source group port-group`
- `policy route6 <v> rule <v> source mac-address`
- `policy route6 <v> rule <v> source port`
- `policy route6 <v> rule <v> state`
- `policy route6 <v> rule <v> tcp flags ack`
- `policy route6 <v> rule <v> tcp flags cwr`
- `policy route6 <v> rule <v> tcp flags ecn`
- `policy route6 <v> rule <v> tcp flags fin`
- `policy route6 <v> rule <v> tcp flags not ack`
- `policy route6 <v> rule <v> tcp flags not cwr`
- `policy route6 <v> rule <v> tcp flags not ecn`
- `policy route6 <v> rule <v> tcp flags not fin`
- `policy route6 <v> rule <v> tcp flags not psh`
- `policy route6 <v> rule <v> tcp flags not rst`
- `policy route6 <v> rule <v> tcp flags not syn`
- `policy route6 <v> rule <v> tcp flags not urg`
- `policy route6 <v> rule <v> tcp flags psh`
- `policy route6 <v> rule <v> tcp flags rst`
- `policy route6 <v> rule <v> tcp flags syn`
- `policy route6 <v> rule <v> tcp flags urg`
- `policy route6 <v> rule <v> tcp mss`
- `policy route6 <v> rule <v> time startdate`
- `policy route6 <v> rule <v> time starttime`
- `policy route6 <v> rule <v> time stopdate`
- `policy route6 <v> rule <v> time stoptime`
- `policy route6 <v> rule <v> time weekdays`

</details>

<details>

<summary>PKI: 13 never tested</summary>

- `pki ca <v> description`
- `pki ca <v> revoke`
- `pki certificate <v> acme domain-name`
- `pki certificate <v> acme email`
- `pki certificate <v> acme listen-address`
- `pki certificate <v> acme rsa-key-size`
- `pki certificate <v> acme url`
- `pki certificate <v> private password-protected`
- `pki key-pair <v> private password-protected`
- `pki openssh <v> private password-protected`
- `pki openvpn shared-secret <v> version`
- `pki x509 default organization`
- `pki x509 default state`

</details>

<details>

<summary>Service: 735 never tested</summary>

- `service broadcast-relay disable`
- `service broadcast-relay id <v>`
- `service broadcast-relay id <v> address`
- `service broadcast-relay id <v> description`
- `service broadcast-relay id <v> disable`
- `service broadcast-relay id <v> interface`
- `service broadcast-relay id <v> port`
- `service config-sync section interfaces bonding`
- `service config-sync section interfaces bridge`
- `service config-sync section interfaces ethernet`
- `service config-sync section interfaces geneve`
- `service config-sync section interfaces input`
- `service config-sync section interfaces l2tpv3`
- `service config-sync section interfaces loopback`
- `service config-sync section interfaces macsec`
- `service config-sync section interfaces openvpn`
- `service config-sync section interfaces pppoe`
- `service config-sync section interfaces pseudo-ethernet`
- `service config-sync section interfaces sstpc`
- `service config-sync section interfaces tunnel`
- `service config-sync section interfaces virtual-ethernet`
- `service config-sync section interfaces vti`
- `service config-sync section interfaces vxlan`
- `service config-sync section interfaces wireguard`
- `service config-sync section interfaces wireless`
- `service config-sync section interfaces wwan`
- `service config-sync section pki`
- `service config-sync section protocols babel`
- `service config-sync section protocols bfd`
- `service config-sync section protocols bgp`
- `service config-sync section protocols failover`
- `service config-sync section protocols igmp-proxy`
- `service config-sync section protocols isis`
- `service config-sync section protocols mpls`
- `service config-sync section protocols nhrp`
- `service config-sync section protocols ospf`
- `service config-sync section protocols ospfv3`
- `service config-sync section protocols pim`
- `service config-sync section protocols pim6`
- `service config-sync section protocols rip`
- `service config-sync section protocols ripng`
- `service config-sync section protocols rpki`
- `service config-sync section protocols segment-routing`
- `service config-sync section protocols static`
- `service config-sync section qos interface`
- `service config-sync section service console-server`
- `service config-sync section service dhcp-relay`
- `service config-sync section service dhcp-server`
- `service config-sync section service dhcpv6-relay`
- `service config-sync section service dhcpv6-server`
- `service config-sync section service dns`
- `service config-sync section service lldp`
- `service config-sync section service mdns`
- `service config-sync section service monitoring`
- `service config-sync section service ndp-proxy`
- `service config-sync section service ntp`
- `service config-sync section service snmp`
- `service config-sync section service tftp-server`
- `service config-sync section service webproxy`
- `service config-sync section system flow-accounting`
- `service config-sync section system login`
- `service config-sync section system option`
- `service config-sync section system sflow`
- `service config-sync section system sysctl`
- `service config-sync section vpn`
- `service config-sync section vrf`
- `service console-server device <v> stop-bits`
- `service dhcp-relay disable`
- `service dhcp-relay interface`
- `service dhcp-relay listen-interface`
- `service dhcp-relay relay-options hop-count`
- `service dhcp-relay relay-options max-size`
- `service dhcp-relay relay-options relay-agents-packets`
- `service dhcp-relay server`
- `service dhcp-relay upstream-interface`
- `service dhcp-server client-class <v> disable`
- `service dhcp-server client-class <v> hostname substring value`
- `service dhcp-server client-class <v> option bootfile-name`
- `service dhcp-server client-class <v> option bootfile-server`
- `service dhcp-server client-class <v> option bootfile-size`
- `service dhcp-server client-class <v> option captive-portal`
- `service dhcp-server client-class <v> option capwap-controller`
- `service dhcp-server client-class <v> option client-prefix-length`
- `service dhcp-server client-class <v> option default-router`
- `service dhcp-server client-class <v> option domain-name`
- `service dhcp-server client-class <v> option domain-search`
- `service dhcp-server client-class <v> option interface-mtu`
- `service dhcp-server client-class <v> option ip-forwarding`
- `service dhcp-server client-class <v> option ipv6-only-preferred`
- `service dhcp-server client-class <v> option name-server`
- `service dhcp-server client-class <v> option pop-server`
- `service dhcp-server client-class <v> option server-identifier`
- `service dhcp-server client-class <v> option smtp-server`
- `service dhcp-server client-class <v> option static-route <v>`
- `service dhcp-server client-class <v> option static-route <v> next-hop`
- `service dhcp-server client-class <v> option tftp-server-name`
- `service dhcp-server client-class <v> option time-offset`
- `service dhcp-server client-class <v> option time-server`
- `service dhcp-server client-class <v> option time-zone`
- `service dhcp-server client-class <v> option vendor-option ubiquiti unifi-controller`
- `service dhcp-server client-class <v> option wins-server`
- `service dhcp-server client-class <v> option wpad-url`
- `service dhcp-server client-class <v> vendor-class-id value`
- `service dhcp-server dynamic-dns-update conflict-resolution`
- `service dhcp-server dynamic-dns-update forward-domain <v> dns-server <v> port`
- `service dhcp-server dynamic-dns-update generated-prefix`
- `service dhcp-server dynamic-dns-update hostname-char-replacement`
- `service dhcp-server dynamic-dns-update hostname-char-set`
- `service dhcp-server dynamic-dns-update override-client-update`
- `service dhcp-server dynamic-dns-update override-no-update`
- `service dhcp-server dynamic-dns-update replace-client-name`
- `service dhcp-server dynamic-dns-update reverse-domain <v>`
- `service dhcp-server dynamic-dns-update reverse-domain <v> dns-server <v>`
- `service dhcp-server dynamic-dns-update reverse-domain <v> dns-server <v> address`
- `service dhcp-server dynamic-dns-update reverse-domain <v> dns-server <v> port`
- `service dhcp-server dynamic-dns-update reverse-domain <v> key-name`
- `service dhcp-server dynamic-dns-update send-updates`
- `service dhcp-server dynamic-dns-update ttl-percent`
- `service dhcp-server dynamic-dns-update update-on-renew`
- `service dhcp-server high-availability ca-certificate`
- `service dhcp-server high-availability certificate`
- `service dhcp-server high-availability mode`
- `service dhcp-server listen-address`
- `service dhcp-server log-level`
- `service dhcp-server shared-network-name <v> dynamic-dns-update conflict-resolution`
- `service dhcp-server shared-network-name <v> dynamic-dns-update generated-prefix`
- `service dhcp-server shared-network-name <v> dynamic-dns-update hostname-char-replacement`
- `service dhcp-server shared-network-name <v> dynamic-dns-update hostname-char-set`
- `service dhcp-server shared-network-name <v> dynamic-dns-update override-client-update`
- `service dhcp-server shared-network-name <v> dynamic-dns-update override-no-update`
- `service dhcp-server shared-network-name <v> dynamic-dns-update qualifying-suffix`
- `service dhcp-server shared-network-name <v> dynamic-dns-update send-updates`
- `service dhcp-server shared-network-name <v> dynamic-dns-update ttl-percent`
- `service dhcp-server shared-network-name <v> dynamic-dns-update update-on-renew`
- `service dhcp-server shared-network-name <v> option bootfile-size`
- `service dhcp-server shared-network-name <v> option capwap-controller`
- `service dhcp-server shared-network-name <v> option client-prefix-length`
- `service dhcp-server shared-network-name <v> option ip-forwarding`
- `service dhcp-server shared-network-name <v> option ipv6-only-preferred`
- `service dhcp-server shared-network-name <v> option pop-server`
- `service dhcp-server shared-network-name <v> option server-identifier`
- `service dhcp-server shared-network-name <v> option smtp-server`
- `service dhcp-server shared-network-name <v> option tftp-server-name`
- `service dhcp-server shared-network-name <v> option time-server`
- `service dhcp-server shared-network-name <v> option wins-server`
- `service dhcp-server shared-network-name <v> subnet <v> client-class`
- `service dhcp-server shared-network-name <v> subnet <v> description`
- `service dhcp-server shared-network-name <v> subnet <v> disable`
- `service dhcp-server shared-network-name <v> subnet <v> dynamic-dns-update conflict-resolution`
- `service dhcp-server shared-network-name <v> subnet <v> dynamic-dns-update generated-prefix`
- `service dhcp-server shared-network-name <v> subnet <v> dynamic-dns-update hostname-char-replacement`
- `service dhcp-server shared-network-name <v> subnet <v> dynamic-dns-update hostname-char-set`
- `service dhcp-server shared-network-name <v> subnet <v> dynamic-dns-update override-client-update`
- `service dhcp-server shared-network-name <v> subnet <v> dynamic-dns-update override-no-update`
- `service dhcp-server shared-network-name <v> subnet <v> dynamic-dns-update qualifying-suffix`
- `service dhcp-server shared-network-name <v> subnet <v> dynamic-dns-update replace-client-name`
- `service dhcp-server shared-network-name <v> subnet <v> dynamic-dns-update send-updates`
- `service dhcp-server shared-network-name <v> subnet <v> dynamic-dns-update ttl-percent`
- `service dhcp-server shared-network-name <v> subnet <v> dynamic-dns-update update-on-renew`
- `service dhcp-server shared-network-name <v> subnet <v> ignore-client-id`
- `service dhcp-server shared-network-name <v> subnet <v> option bootfile-name`
- `service dhcp-server shared-network-name <v> subnet <v> option bootfile-server`
- `service dhcp-server shared-network-name <v> subnet <v> option bootfile-size`
- `service dhcp-server shared-network-name <v> subnet <v> option captive-portal`
- `service dhcp-server shared-network-name <v> subnet <v> option capwap-controller`
- `service dhcp-server shared-network-name <v> subnet <v> option client-prefix-length`
- `service dhcp-server shared-network-name <v> subnet <v> option domain-name`
- `service dhcp-server shared-network-name <v> subnet <v> option domain-search`
- `service dhcp-server shared-network-name <v> subnet <v> option interface-mtu`
- `service dhcp-server shared-network-name <v> subnet <v> option ip-forwarding`
- `service dhcp-server shared-network-name <v> subnet <v> option ipv6-only-preferred`
- `service dhcp-server shared-network-name <v> subnet <v> option name-server`
- `service dhcp-server shared-network-name <v> subnet <v> option ntp-server`
- `service dhcp-server shared-network-name <v> subnet <v> option pop-server`
- `service dhcp-server shared-network-name <v> subnet <v> option server-identifier`
- `service dhcp-server shared-network-name <v> subnet <v> option smtp-server`
- `service dhcp-server shared-network-name <v> subnet <v> option static-route <v>`
- `service dhcp-server shared-network-name <v> subnet <v> option static-route <v> next-hop`
- `service dhcp-server shared-network-name <v> subnet <v> option tftp-server-name`
- `service dhcp-server shared-network-name <v> subnet <v> option time-offset`
- `service dhcp-server shared-network-name <v> subnet <v> option time-server`
- `service dhcp-server shared-network-name <v> subnet <v> option time-zone`
- `service dhcp-server shared-network-name <v> subnet <v> option vendor-option ubiquiti unifi-controller`
- `service dhcp-server shared-network-name <v> subnet <v> option wins-server`
- `service dhcp-server shared-network-name <v> subnet <v> option wpad-url`
- `service dhcp-server shared-network-name <v> subnet <v> ping-check`
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option bootfile-size`
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option captive-portal`
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option capwap-controller`
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option client-prefix-length`
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option default-router`
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option domain-search`
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option interface-mtu`
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option ip-forwarding`
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option ipv6-only-preferred`
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option name-server`
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option ntp-server`
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option pop-server`
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option server-identifier`
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option smtp-server`
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option static-route <v>`
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option static-route <v> next-hop`
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option tftp-server-name`
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option time-offset`
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option time-server`
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option time-zone`
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option vendor-option ubiquiti unifi-controller`
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option wins-server`
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option wpad-url`
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> description`
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option bootfile-server`
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option bootfile-size`
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option captive-portal`
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option capwap-controller`
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option client-prefix-length`
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option domain-name`
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option domain-search`
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option interface-mtu`
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option ip-forwarding`
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option ipv6-only-preferred`
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option name-server`
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option ntp-server`
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option pop-server`
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option server-identifier`
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option smtp-server`
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option static-route <v>`
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option static-route <v> next-hop`
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option tftp-server-name`
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option time-offset`
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option time-server`
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option time-zone`
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option vendor-option ubiquiti unifi-controller`
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option wins-server`
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option wpad-url`
- `service dhcpv6-relay disable`
- `service dhcpv6-relay listen-interface <v>`
- `service dhcpv6-relay listen-interface <v> address`
- `service dhcpv6-relay max-hop-count`
- `service dhcpv6-relay upstream-interface <v>`
- `service dhcpv6-relay upstream-interface <v> address`
- `service dhcpv6-relay use-interface-id-option`
- `service dhcpv6-server disable`
- `service dhcpv6-server disable-route-autoinstall`
- `service dhcpv6-server global-parameters name-server`
- `service dhcpv6-server listen-interface`
- `service dhcpv6-server log-level`
- `service dhcpv6-server preference`
- `service dhcpv6-server shared-network-name <v> disable`
- `service dhcpv6-server shared-network-name <v> interface`
- `service dhcpv6-server shared-network-name <v> option capwap-controller`
- `service dhcpv6-server shared-network-name <v> option domain-search`
- `service dhcpv6-server shared-network-name <v> option info-refresh-time`
- `service dhcpv6-server shared-network-name <v> option nis-domain`
- `service dhcpv6-server shared-network-name <v> option nis-server`
- `service dhcpv6-server shared-network-name <v> option nisplus-domain`
- `service dhcpv6-server shared-network-name <v> option nisplus-server`
- `service dhcpv6-server shared-network-name <v> option sip-server`
- `service dhcpv6-server shared-network-name <v> option sntp-server`
- `service dhcpv6-server shared-network-name <v> option time-zone`
- `service dhcpv6-server shared-network-name <v> option vendor-option cisco tftp-server`
- `service dhcpv6-server shared-network-name <v> subnet <v> interface`
- `service dhcpv6-server shared-network-name <v> subnet <v> lease-time default`
- `service dhcpv6-server shared-network-name <v> subnet <v> lease-time maximum`
- `service dhcpv6-server shared-network-name <v> subnet <v> lease-time minimum`
- `service dhcpv6-server shared-network-name <v> subnet <v> option captive-portal`
- `service dhcpv6-server shared-network-name <v> subnet <v> option capwap-controller`
- `service dhcpv6-server shared-network-name <v> subnet <v> option domain-search`
- `service dhcpv6-server shared-network-name <v> subnet <v> option info-refresh-time`
- `service dhcpv6-server shared-network-name <v> subnet <v> option name-server`
- `service dhcpv6-server shared-network-name <v> subnet <v> option nis-domain`
- `service dhcpv6-server shared-network-name <v> subnet <v> option nis-server`
- `service dhcpv6-server shared-network-name <v> subnet <v> option nisplus-domain`
- `service dhcpv6-server shared-network-name <v> subnet <v> option nisplus-server`
- `service dhcpv6-server shared-network-name <v> subnet <v> option sip-server`
- `service dhcpv6-server shared-network-name <v> subnet <v> option sntp-server`
- `service dhcpv6-server shared-network-name <v> subnet <v> option time-zone`
- `service dhcpv6-server shared-network-name <v> subnet <v> prefix-delegation prefix <v> excluded-prefix`
- `service dhcpv6-server shared-network-name <v> subnet <v> prefix-delegation prefix <v> excluded-prefix-length`
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option captive-portal`
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option capwap-controller`
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option domain-search`
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option info-refresh-time`
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option name-server`
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option nis-domain`
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option nis-server`
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option nisplus-domain`
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option nisplus-server`
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option sip-server`
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option sntp-server`
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option time-zone`
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option vendor-option cisco tftp-server`
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> disable`
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> ipv6-prefix`
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option captive-portal`
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option capwap-controller`
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option domain-search`
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option info-refresh-time`
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option nis-domain`
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option nis-server`
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option nisplus-domain`
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option nisplus-server`
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option sip-server`
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option sntp-server`
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option time-zone`
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option vendor-option cisco tftp-server`
- `service dns dynamic interval`
- `service dns dynamic name <v> address web skip`
- `service dns dynamic name <v> address web url`
- `service dns dynamic name <v> description`
- `service dns dynamic name <v> expiry-time`
- `service dns dynamic name <v> ip-version`
- `service dns dynamic name <v> key`
- `service dns dynamic name <v> ttl`
- `service dns dynamic name <v> wait-time`
- `service dns dynamic name <v> zone`
- `service dns dynamic vrf`
- `service dns forwarding authoritative-domain <v> disable`
- `service dns forwarding authoritative-domain <v> records a <v> ttl`
- `service dns forwarding authoritative-domain <v> records aaaa <v> disable`
- `service dns forwarding authoritative-domain <v> records cname <v> disable`
- `service dns forwarding authoritative-domain <v> records cname <v> ttl`
- `service dns forwarding authoritative-domain <v> records mx <v> disable`
- `service dns forwarding authoritative-domain <v> records mx <v> ttl`
- `service dns forwarding authoritative-domain <v> records naptr <v> disable`
- `service dns forwarding authoritative-domain <v> records naptr <v> rule <v> lookup-a`
- `service dns forwarding authoritative-domain <v> records naptr <v> rule <v> lookup-srv`
- `service dns forwarding authoritative-domain <v> records naptr <v> rule <v> order`
- `service dns forwarding authoritative-domain <v> records naptr <v> rule <v> preference`
- `service dns forwarding authoritative-domain <v> records naptr <v> rule <v> protocol-specific`
- `service dns forwarding authoritative-domain <v> records naptr <v> ttl`
- `service dns forwarding authoritative-domain <v> records ns <v> disable`
- `service dns forwarding authoritative-domain <v> records ns <v> ttl`
- `service dns forwarding authoritative-domain <v> records ptr <v> disable`
- `service dns forwarding authoritative-domain <v> records ptr <v> ttl`
- `service dns forwarding authoritative-domain <v> records spf <v> disable`
- `service dns forwarding authoritative-domain <v> records spf <v> ttl`
- `service dns forwarding authoritative-domain <v> records srv <v> disable`
- `service dns forwarding authoritative-domain <v> records srv <v> entry <v> priority`
- `service dns forwarding authoritative-domain <v> records srv <v> entry <v> weight`
- `service dns forwarding authoritative-domain <v> records srv <v> ttl`
- `service dns forwarding authoritative-domain <v> records txt <v> disable`
- `service dns forwarding authoritative-domain <v> records txt <v> ttl`
- `service dns forwarding cache-size`
- `service dns forwarding dhcp`
- `service dns forwarding dnssec`
- `service dns forwarding domain <v>`
- `service dns forwarding domain <v> addnta`
- `service dns forwarding domain <v> name-server <v>`
- `service dns forwarding domain <v> name-server <v> port`
- `service dns forwarding domain <v> recursion-desired`
- `service dns forwarding ignore-hosts-file`
- `service dns forwarding name-server <v>`
- `service dns forwarding name-server <v> port`
- `service dns forwarding negative-ttl`
- `service dns forwarding no-serve-rfc1918`
- `service dns forwarding port`
- `service dns forwarding source-address`
- `service dns forwarding system`
- `service dns forwarding zone-cache <v> options refresh on-reload`
- `service dns forwarding zone-cache <v> source axfr`
- `service event-handler event <v>`
- `service event-handler event <v> filter pattern`
- `service event-handler event <v> filter syslog-identifier`
- `service event-handler event <v> script arguments`
- `service event-handler event <v> script environment <v>`
- `service event-handler event <v> script environment <v> value`
- `service event-handler event <v> script path`
- `service https allow-client address`
- `service https api graphql authentication expiration`
- `service https api graphql authentication secret-length`
- `service https api graphql authentication type`
- `service https api graphql cors allow-origin`
- `service https api graphql introspection`
- `service https api keys id <v>`
- `service https api keys id <v> key`
- `service https api rest strict`
- `service https certificates ca-certificate`
- `service https certificates certificate`
- `service https certificates dh-params`
- `service https certificates verify-client`
- `service https enable-http-redirect`
- `service https listen-address`
- `service https port`
- `service https request-body-size-limit`
- `service https tls-version`
- `service https vrf`
- `service ipoe-server authentication radius accounting-interim-interval`
- `service ipoe-server authentication radius acct-interim-jitter`
- `service ipoe-server authentication radius acct-timeout`
- `service ipoe-server authentication radius dynamic-author key`
- `service ipoe-server authentication radius dynamic-author port`
- `service ipoe-server authentication radius dynamic-author server`
- `service ipoe-server authentication radius max-try`
- `service ipoe-server authentication radius message-authenticator include-access-request`
- `service ipoe-server authentication radius message-authenticator require-access-response`
- `service ipoe-server authentication radius nas-identifier`
- `service ipoe-server authentication radius nas-ip-address`
- `service ipoe-server authentication radius preallocate-vif`
- `service ipoe-server authentication radius rate-limit attribute`
- `service ipoe-server authentication radius rate-limit enable`
- `service ipoe-server authentication radius rate-limit multiplier`
- `service ipoe-server authentication radius rate-limit vendor`
- `service ipoe-server authentication radius server <v>`
- `service ipoe-server authentication radius server <v> acct-port`
- `service ipoe-server authentication radius server <v> backup`
- `service ipoe-server authentication radius server <v> disable`
- `service ipoe-server authentication radius server <v> disable-accounting`
- `service ipoe-server authentication radius server <v> fail-time`
- `service ipoe-server authentication radius server <v> key`
- `service ipoe-server authentication radius server <v> port`
- `service ipoe-server authentication radius server <v> priority`
- `service ipoe-server authentication radius source-address`
- `service ipoe-server authentication radius timeout`
- `service ipoe-server client-ip-pool <v> next-pool`
- `service ipoe-server client-ipv6-pool <v>`
- `service ipoe-server client-ipv6-pool <v> delegate <v>`
- `service ipoe-server client-ipv6-pool <v> delegate <v> delegation-prefix`
- `service ipoe-server client-ipv6-pool <v> prefix <v>`
- `service ipoe-server client-ipv6-pool <v> prefix <v> mask`
- `service ipoe-server default-ipv6-pool`
- `service ipoe-server description`
- `service ipoe-server extended-scripts on-change`
- `service ipoe-server extended-scripts on-down`
- `service ipoe-server extended-scripts on-pre-up`
- `service ipoe-server extended-scripts on-up`
- `service ipoe-server interface <v> external-dhcp dhcp-relay`
- `service ipoe-server interface <v> external-dhcp giaddr`
- `service ipoe-server interface <v> lua-username`
- `service ipoe-server interface <v> mode`
- `service ipoe-server interface <v> start-session`
- `service ipoe-server limits burst`
- `service ipoe-server limits connection-limit`
- `service ipoe-server limits timeout`
- `service ipoe-server lua-file`
- `service ipoe-server max-concurrent-sessions`
- `service ipoe-server max-lease-time`
- `service ipoe-server rebind-time`
- `service ipoe-server renew-time`
- `service ipoe-server shaper fwmark`
- `service ipoe-server snmp master-agent`
- `service ipoe-server thread-count`
- `service lldp interface <v>`
- `service lldp interface <v> location coordinate-based altitude`
- `service lldp interface <v> location coordinate-based datum`
- `service lldp interface <v> location coordinate-based latitude`
- `service lldp interface <v> location coordinate-based longitude`
- `service lldp interface <v> location elin`
- `service lldp interface <v> mode`
- `service lldp legacy-protocols cdp`
- `service lldp legacy-protocols edp`
- `service lldp legacy-protocols fdp`
- `service lldp legacy-protocols sonmp`
- `service lldp management-address`
- `service lldp snmp`
- `service monitoring network-event event addr`
- `service monitoring network-event event link`
- `service monitoring network-event event neigh`
- `service monitoring network-event event route`
- `service monitoring network-event event rule`
- `service monitoring network-event log-level`
- `service monitoring network-event queue-size`
- `service monitoring prometheus blackbox-exporter listen-address`
- `service monitoring prometheus blackbox-exporter modules dns name <v> preferred-ip-protocol`
- `service monitoring prometheus blackbox-exporter modules dns name <v> timeout`
- `service monitoring prometheus blackbox-exporter modules icmp name <v> timeout`
- `service monitoring prometheus blackbox-exporter port`
- `service monitoring prometheus blackbox-exporter vrf`
- `service monitoring prometheus frr-exporter collector bgp accept-filtered-prefixes`
- `service monitoring prometheus frr-exporter collector bgp advertised-prefixes`
- `service monitoring prometheus frr-exporter collector bgp peer-description`
- `service monitoring prometheus frr-exporter collector bgp peer-group`
- `service monitoring prometheus frr-exporter collector bgp peer-hostname`
- `service monitoring prometheus frr-exporter collector bgp peer-type`
- `service monitoring prometheus frr-exporter collector bgp-l2-vpn`
- `service monitoring prometheus frr-exporter collector detailed-routes`
- `service monitoring prometheus frr-exporter collector ospf-instance`
- `service monitoring prometheus frr-exporter collector pim`
- `service monitoring prometheus frr-exporter listen-address`
- `service monitoring prometheus frr-exporter port`
- `service monitoring prometheus frr-exporter vrf`
- `service monitoring prometheus node-exporter collectors textfile`
- `service monitoring prometheus node-exporter listen-address`
- `service monitoring prometheus node-exporter port`
- `service monitoring prometheus node-exporter vrf`
- `service monitoring prometheus vpp-exporter port`
- `service monitoring prometheus vpp-exporter stat-group`
- `service monitoring prometheus vpp-exporter vrf`
- `service monitoring telegraf agent collection-jitter`
- `service monitoring telegraf agent debug`
- `service monitoring telegraf agent flush-jitter`
- `service monitoring telegraf azure-data-explorer group-metrics`
- `service monitoring telegraf azure-data-explorer table`
- `service monitoring telegraf influxdb bucket`
- `service monitoring telegraf influxdb port`
- `service monitoring telegraf influxdb tls ca-certificate`
- `service monitoring telegraf influxdb tls certificate`
- `service monitoring telegraf influxdb tls server-name`
- `service monitoring telegraf loki metric-name-label`
- `service monitoring telegraf prometheus input <v> insecure`
- `service monitoring telegraf prometheus input <v> username`
- `service monitoring telegraf prometheus-client allow-from`
- `service monitoring telegraf prometheus-client listen-address`
- `service monitoring telegraf prometheus-client metric-version`
- `service monitoring telegraf source`
- `service monitoring telegraf splunk authentication insecure`
- `service monitoring zabbix-agent authentication mode`
- `service monitoring zabbix-agent authentication psk id`
- `service monitoring zabbix-agent authentication psk secret`
- `service monitoring zabbix-agent directory`
- `service monitoring zabbix-agent host-name`
- `service monitoring zabbix-agent limits buffer-flush-interval`
- `service monitoring zabbix-agent limits buffer-size`
- `service monitoring zabbix-agent listen-address`
- `service monitoring zabbix-agent log debug-level`
- `service monitoring zabbix-agent log remote-commands`
- `service monitoring zabbix-agent log size`
- `service monitoring zabbix-agent port`
- `service monitoring zabbix-agent server`
- `service monitoring zabbix-agent server-active <v>`
- `service monitoring zabbix-agent server-active <v> port`
- `service monitoring zabbix-agent timeout`
- `service monitoring zabbix-agent vrf`
- `service ndp-proxy interface <v>`
- `service ndp-proxy interface <v> disable`
- `service ndp-proxy interface <v> enable-router-bit`
- `service ndp-proxy interface <v> prefix <v>`
- `service ndp-proxy interface <v> prefix <v> disable`
- `service ndp-proxy interface <v> prefix <v> interface`
- `service ndp-proxy interface <v> prefix <v> mode`
- `service ndp-proxy interface <v> timeout`
- `service ndp-proxy interface <v> ttl`
- `service ndp-proxy route-refresh`
- `service ntp allow-client address`
- `service ntp interface`
- `service ntp leap-second`
- `service ntp listen-address`
- `service ntp local-stratum`
- `service ntp server <v> interleave`
- `service ntp server <v> noselect`
- `service ntp server <v> nts`
- `service ntp server <v> pool`
- `service ntp server <v> prefer`
- `service ntp server <v> ptp`
- `service ntp source-address`
- `service ntp source-interface`
- `service ntp timestamp interface <v> receive-filter`
- `service ntp vrf`
- `service pppoe-server accept-any-service`
- `service pppoe-server authentication any-login`
- `service pppoe-server authentication local-users username <v> disable`
- `service pppoe-server authentication mode`
- `service pppoe-server authentication protocols`
- `service pppoe-server authentication radius accounting-interim-interval`
- `service pppoe-server authentication radius acct-interim-jitter`
- `service pppoe-server authentication radius acct-timeout`
- `service pppoe-server authentication radius dynamic-author key`
- `service pppoe-server authentication radius dynamic-author port`
- `service pppoe-server authentication radius dynamic-author server`
- `service pppoe-server authentication radius max-try`
- `service pppoe-server authentication radius message-authenticator include-access-request`
- `service pppoe-server authentication radius message-authenticator require-access-response`
- `service pppoe-server authentication radius nas-identifier`
- `service pppoe-server authentication radius nas-ip-address`
- `service pppoe-server authentication radius preallocate-vif`
- `service pppoe-server authentication radius rate-limit attribute`
- `service pppoe-server authentication radius rate-limit enable`
- `service pppoe-server authentication radius rate-limit multiplier`
- `service pppoe-server authentication radius rate-limit vendor`
- `service pppoe-server authentication radius server <v> acct-port`
- `service pppoe-server authentication radius server <v> backup`
- `service pppoe-server authentication radius server <v> disable`
- `service pppoe-server authentication radius server <v> disable-accounting`
- `service pppoe-server authentication radius server <v> fail-time`
- `service pppoe-server authentication radius server <v> port`
- `service pppoe-server authentication radius server <v> priority`
- `service pppoe-server authentication radius source-address`
- `service pppoe-server authentication radius timeout`
- `service pppoe-server client-ip-pool <v> next-pool`
- `service pppoe-server client-ipv6-pool <v> prefix <v> mask`
- `service pppoe-server description`
- `service pppoe-server extended-scripts on-change`
- `service pppoe-server extended-scripts on-down`
- `service pppoe-server extended-scripts on-pre-up`
- `service pppoe-server extended-scripts on-up`
- `service pppoe-server interface <v> vlan-mon`
- `service pppoe-server limits burst`
- `service pppoe-server limits connection-limit`
- `service pppoe-server limits timeout`
- `service pppoe-server log level`
- `service pppoe-server mtu`
- `service pppoe-server name-server`
- `service pppoe-server ppp-options disable-ccp`
- `service pppoe-server ppp-options interface-cache`
- `service pppoe-server ppp-options ipv4`
- `service pppoe-server ppp-options ipv6-accept-peer-interface-id`
- `service pppoe-server ppp-options ipv6-interface-id`
- `service pppoe-server ppp-options ipv6-peer-interface-id`
- `service pppoe-server ppp-options ipv6-peer-interface-id-secret`
- `service pppoe-server ppp-options lcp-echo-failure`
- `service pppoe-server ppp-options lcp-echo-interval`
- `service pppoe-server ppp-options lcp-echo-timeout`
- `service pppoe-server ppp-options min-mtu`
- `service pppoe-server ppp-options mppe`
- `service pppoe-server ppp-options mru`
- `service pppoe-server shaper fwmark`
- `service pppoe-server snmp master-agent`
- `service pppoe-server thread-count`
- `service pppoe-server wins-server`
- `service router-advert interface <v> auto-ignore`
- `service router-advert interface <v> default-lifetime`
- `service router-advert interface <v> default-preference`
- `service router-advert interface <v> dnssl`
- `service router-advert interface <v> hop-limit`
- `service router-advert interface <v> interval max`
- `service router-advert interface <v> interval min`
- `service router-advert interface <v> link-mtu`
- `service router-advert interface <v> managed-flag`
- `service router-advert interface <v> nat64prefix <v> valid-lifetime`
- `service router-advert interface <v> no-send-interval`
- `service router-advert interface <v> other-config-flag`
- `service router-advert interface <v> prefix <v> base-interface`
- `service router-advert interface <v> prefix <v> decrement-lifetime`
- `service router-advert interface <v> prefix <v> deprecate-prefix`
- `service router-advert interface <v> prefix <v> no-autonomous-flag`
- `service router-advert interface <v> prefix <v> no-on-link-flag`
- `service router-advert interface <v> reachable-time`
- `service router-advert interface <v> retrans-timer`
- `service router-advert interface <v> route <v> no-remove-route`
- `service router-advert interface <v> route <v> valid-lifetime`
- `service router-advert interface <v> source-address`
- `service sla owamp-server port`
- `service sla twamp-server port`
- `service snmp community <v> authorization`
- `service snmp community <v> client`
- `service snmp description`
- `service snmp listen-address <v>`
- `service snmp listen-address <v> port`
- `service snmp location`
- `service snmp protocol`
- `service snmp trap-source`
- `service snmp trap-target <v> port`
- `service snmp v3 group <v> mode`
- `service snmp v3 group <v> seclevel`
- `service snmp v3 trap-target <v> auth type`
- `service snmp v3 trap-target <v> port`
- `service snmp v3 trap-target <v> privacy type`
- `service snmp v3 trap-target <v> protocol`
- `service snmp v3 trap-target <v> type`
- `service snmp v3 user <v> mode`
- `service snmp v3 view <v> oid <v> exclude`
- `service snmp v3 view <v> oid <v> mask`
- `service ssh access-control allow group`
- `service ssh access-control allow user`
- `service ssh access-control deny group`
- `service ssh access-control deny user`
- `service ssh cipher`
- `service ssh client-keepalive-interval`
- `service ssh disable-host-validation`
- `service ssh disable-password-authentication`
- `service ssh dynamic-protection allow-from`
- `service ssh dynamic-protection block-time`
- `service ssh dynamic-protection detect-time`
- `service ssh dynamic-protection threshold`
- `service ssh fido pin-required`
- `service ssh fido touch-required`
- `service ssh hostkey-algorithm`
- `service ssh key-exchange`
- `service ssh listen-address`
- `service ssh loglevel`
- `service ssh mac`
- `service ssh port`
- `service ssh pubkey-accepted-algorithm`
- `service ssh rekey data`
- `service ssh rekey time`
- `service ssh vrf`
- `service stunnel client <v> options authentication`
- `service stunnel client <v> options domain`
- `service stunnel client <v> ssl ca-certificate`
- `service stunnel client <v> ssl certificate`
- `service stunnel server <v> protocol`
- `service stunnel server <v> ssl ca-certificate`
- `service stunnel server <v> ssl certificate`
- `service suricata log eve filename`
- `service suricata port-group <v> group`
- `service tftp-server allow-upload`
- `service tftp-server directory`
- `service tftp-server listen-address <v>`
- `service tftp-server listen-address <v> vrf`
- `service tftp-server port`
- `service webproxy authentication children`
- `service webproxy authentication credentials-ttl`
- `service webproxy authentication ldap filter-expression`
- `service webproxy authentication ldap persistent-connection`
- `service webproxy authentication ldap port`
- `service webproxy authentication ldap username-attribute`
- `service webproxy authentication ldap version`
- `service webproxy authentication realm`
- `service webproxy cache-peer <v> http-port`
- `service webproxy cache-peer <v> icp-port`
- `service webproxy cache-peer <v> options`
- `service webproxy cache-peer <v> type`
- `service webproxy default-port`
- `service webproxy disable-access-log`
- `service webproxy domain-noncache`
- `service webproxy listen-address <v> port`
- `service webproxy maximum-object-size`
- `service webproxy mem-cache-size`
- `service webproxy minimum-object-size`
- `service webproxy outgoing-address`
- `service webproxy reply-body-max-size`
- `service webproxy safe-ports`
- `service webproxy url-filtering disable`
- `service webproxy url-filtering squidguard allow-category`
- `service webproxy url-filtering squidguard allow-ipaddr-url`
- `service webproxy url-filtering squidguard auto-update update-hour`
- `service webproxy url-filtering squidguard block-category`
- `service webproxy url-filtering squidguard enable-safe-search`
- `service webproxy url-filtering squidguard local-block-url`
- `service webproxy url-filtering squidguard local-ok-url`
- `service webproxy url-filtering squidguard rule <v> allow-category`
- `service webproxy url-filtering squidguard rule <v> allow-ipaddr-url`
- `service webproxy url-filtering squidguard rule <v> block-category`
- `service webproxy url-filtering squidguard rule <v> enable-safe-search`
- `service webproxy url-filtering squidguard rule <v> local-block-keyword`
- `service webproxy url-filtering squidguard rule <v> local-block-url`
- `service webproxy url-filtering squidguard rule <v> local-ok-url`
- `service webproxy url-filtering squidguard rule <v> log`
- `service webproxy url-filtering squidguard rule <v> redirect-url`
- `service webproxy url-filtering squidguard rule <v> time-period`
- `service webproxy url-filtering squidguard source-group <v> description`
- `service webproxy url-filtering squidguard source-group <v> domain`
- `service webproxy url-filtering squidguard source-group <v> ldap-ip-search`
- `service webproxy url-filtering squidguard source-group <v> ldap-user-search`
- `service webproxy url-filtering squidguard source-group <v> user`
- `service webproxy url-filtering squidguard time-period <v> description`

</details>

<details>

<summary>Container: 29 never tested</summary>

- `container name <v> allow-host-pid`
- `container name <v> arguments`
- `container name <v> cpu-quota`
- `container name <v> description`
- `container name <v> entrypoint`
- `container name <v> gid`
- `container name <v> health-check retry`
- `container name <v> health-check timeout`
- `container name <v> log-driver`
- `container name <v> memory`
- `container name <v> port <v> listen-address`
- `container name <v> port <v> protocol`
- `container name <v> privileged`
- `container name <v> restart`
- `container name <v> shared-memory`
- `container name <v> volume <v> propagation`
- `container network <v> mtu`
- `container network <v> type macvlan mode`
- `container network <v> type macvlan parent`
- `container network <v> vrf`
- `container registry <v>`
- `container registry <v> authentication password`
- `container registry <v> authentication username`
- `container registry <v> disable`
- `container registry <v> insecure`
- `container registry <v> mirror address`
- `container registry <v> mirror host-name`
- `container registry <v> mirror path`
- `container registry <v> mirror port`

</details>

<details>

<summary>System: 264 never tested</summary>

- `system acceleration qat`
- `system config-management commit-archive location <v> ftp authentication password`
- `system config-management commit-archive location <v> ftp authentication username`
- `system config-management commit-archive location <v> ftp path`
- `system config-management commit-archive location <v> ftp port`
- `system config-management commit-archive location <v> ftp server`
- `system config-management commit-archive location <v> ftps authentication password`
- `system config-management commit-archive location <v> ftps authentication username`
- `system config-management commit-archive location <v> ftps path`
- `system config-management commit-archive location <v> ftps port`
- `system config-management commit-archive location <v> ftps server`
- `system config-management commit-archive location <v> git authentication password`
- `system config-management commit-archive location <v> git authentication username`
- `system config-management commit-archive location <v> git path`
- `system config-management commit-archive location <v> git port`
- `system config-management commit-archive location <v> git server`
- `system config-management commit-archive location <v> git transport`
- `system config-management commit-archive location <v> https authentication password`
- `system config-management commit-archive location <v> https authentication username`
- `system config-management commit-archive location <v> https path`
- `system config-management commit-archive location <v> https port`
- `system config-management commit-archive location <v> https server`
- `system config-management commit-archive location <v> scp authentication password`
- `system config-management commit-archive location <v> scp authentication username`
- `system config-management commit-archive location <v> scp path`
- `system config-management commit-archive location <v> scp port`
- `system config-management commit-archive location <v> scp server`
- `system config-management commit-archive location <v> sftp authentication password`
- `system config-management commit-archive location <v> sftp authentication username`
- `system config-management commit-archive location <v> sftp path`
- `system config-management commit-archive location <v> sftp port`
- `system config-management commit-archive location <v> sftp server`
- `system config-management commit-archive location <v> ssh authentication password`
- `system config-management commit-archive location <v> ssh authentication username`
- `system config-management commit-archive location <v> ssh path`
- `system config-management commit-archive location <v> ssh port`
- `system config-management commit-archive location <v> ssh server`
- `system config-management commit-archive location <v> tftp path`
- `system config-management commit-archive location <v> tftp port`
- `system config-management commit-archive location <v> tftp server`
- `system config-management commit-archive source-address`
- `system config-management commit-archive vrf`
- `system config-management commit-revisions`
- `system conntrack expect-table-size`
- `system conntrack hash-size`
- `system conntrack ignore ipv4 rule <v> destination address`
- `system conntrack ignore ipv4 rule <v> destination group address-group`
- `system conntrack ignore ipv4 rule <v> destination group domain-group`
- `system conntrack ignore ipv4 rule <v> destination group network-group`
- `system conntrack ignore ipv4 rule <v> destination group port-group`
- `system conntrack ignore ipv4 rule <v> inbound-interface`
- `system conntrack ignore ipv4 rule <v> source address`
- `system conntrack ignore ipv4 rule <v> source group domain-group`
- `system conntrack ignore ipv4 rule <v> source group network-group`
- `system conntrack ignore ipv4 rule <v> source group port-group`
- `system conntrack ignore ipv4 rule <v> source port`
- `system conntrack ignore ipv4 rule <v> tcp flags ack`
- `system conntrack ignore ipv4 rule <v> tcp flags cwr`
- `system conntrack ignore ipv4 rule <v> tcp flags ecn`
- `system conntrack ignore ipv4 rule <v> tcp flags fin`
- `system conntrack ignore ipv4 rule <v> tcp flags not ack`
- `system conntrack ignore ipv4 rule <v> tcp flags not cwr`
- `system conntrack ignore ipv4 rule <v> tcp flags not ecn`
- `system conntrack ignore ipv4 rule <v> tcp flags not fin`
- `system conntrack ignore ipv4 rule <v> tcp flags not psh`
- `system conntrack ignore ipv4 rule <v> tcp flags not rst`
- `system conntrack ignore ipv4 rule <v> tcp flags not syn`
- `system conntrack ignore ipv4 rule <v> tcp flags not urg`
- `system conntrack ignore ipv4 rule <v> tcp flags psh`
- `system conntrack ignore ipv4 rule <v> tcp flags rst`
- `system conntrack ignore ipv4 rule <v> tcp flags urg`
- `system conntrack ignore ipv6 rule <v> description`
- `system conntrack ignore ipv6 rule <v> destination group address-group`
- `system conntrack ignore ipv6 rule <v> destination group domain-group`
- `system conntrack ignore ipv6 rule <v> destination group mac-group`
- `system conntrack ignore ipv6 rule <v> destination group network-group`
- `system conntrack ignore ipv6 rule <v> destination group port-group`
- `system conntrack ignore ipv6 rule <v> destination port`
- `system conntrack ignore ipv6 rule <v> inbound-interface`
- `system conntrack ignore ipv6 rule <v> protocol`
- `system conntrack ignore ipv6 rule <v> source address`
- `system conntrack ignore ipv6 rule <v> source group address-group`
- `system conntrack ignore ipv6 rule <v> source group domain-group`
- `system conntrack ignore ipv6 rule <v> source group mac-group`
- `system conntrack ignore ipv6 rule <v> source group network-group`
- `system conntrack ignore ipv6 rule <v> source group port-group`
- `system conntrack ignore ipv6 rule <v> source port`
- `system conntrack ignore ipv6 rule <v> tcp flags ack`
- `system conntrack ignore ipv6 rule <v> tcp flags cwr`
- `system conntrack ignore ipv6 rule <v> tcp flags ecn`
- `system conntrack ignore ipv6 rule <v> tcp flags fin`
- `system conntrack ignore ipv6 rule <v> tcp flags not ack`
- `system conntrack ignore ipv6 rule <v> tcp flags not cwr`
- `system conntrack ignore ipv6 rule <v> tcp flags not ecn`
- `system conntrack ignore ipv6 rule <v> tcp flags not fin`
- `system conntrack ignore ipv6 rule <v> tcp flags not psh`
- `system conntrack ignore ipv6 rule <v> tcp flags not rst`
- `system conntrack ignore ipv6 rule <v> tcp flags not syn`
- `system conntrack ignore ipv6 rule <v> tcp flags not urg`
- `system conntrack ignore ipv6 rule <v> tcp flags psh`
- `system conntrack ignore ipv6 rule <v> tcp flags rst`
- `system conntrack ignore ipv6 rule <v> tcp flags syn`
- `system conntrack ignore ipv6 rule <v> tcp flags urg`
- `system conntrack log event destroy icmp`
- `system conntrack log event destroy other`
- `system conntrack log event destroy tcp`
- `system conntrack log event destroy udp`
- `system conntrack log event new other`
- `system conntrack log event new tcp`
- `system conntrack log event new udp`
- `system conntrack log event update icmp`
- `system conntrack log event update other`
- `system conntrack log event update tcp`
- `system conntrack log event update udp`
- `system conntrack log log-level`
- `system conntrack log queue-size`
- `system conntrack modules h323`
- `system conntrack modules nfs`
- `system conntrack modules pptp`
- `system conntrack modules rtsp`
- `system conntrack modules sqlnet`
- `system conntrack modules tftp`
- `system conntrack tcp half-open-connections`
- `system conntrack tcp loose`
- `system conntrack tcp max-retrans`
- `system conntrack timeout custom ipv4 rule <v> inbound-interface`
- `system conntrack timeout custom ipv4 rule <v> protocol tcp close`
- `system conntrack timeout custom ipv4 rule <v> protocol tcp close-wait`
- `system conntrack timeout custom ipv4 rule <v> protocol tcp fin-wait`
- `system conntrack timeout custom ipv4 rule <v> protocol tcp last-ack`
- `system conntrack timeout custom ipv4 rule <v> protocol tcp syn-recv`
- `system conntrack timeout custom ipv4 rule <v> protocol tcp syn-sent`
- `system conntrack timeout custom ipv4 rule <v> protocol tcp time-wait`
- `system conntrack timeout custom ipv4 rule <v> protocol udp replied`
- `system conntrack timeout custom ipv4 rule <v> source address`
- `system conntrack timeout custom ipv4 rule <v> source port`
- `system conntrack timeout custom ipv6 rule <v> description`
- `system conntrack timeout custom ipv6 rule <v> destination address`
- `system conntrack timeout custom ipv6 rule <v> destination port`
- `system conntrack timeout custom ipv6 rule <v> inbound-interface`
- `system conntrack timeout custom ipv6 rule <v> protocol tcp close`
- `system conntrack timeout custom ipv6 rule <v> protocol tcp close-wait`
- `system conntrack timeout custom ipv6 rule <v> protocol tcp established`
- `system conntrack timeout custom ipv6 rule <v> protocol tcp fin-wait`
- `system conntrack timeout custom ipv6 rule <v> protocol tcp last-ack`
- `system conntrack timeout custom ipv6 rule <v> protocol tcp syn-recv`
- `system conntrack timeout custom ipv6 rule <v> protocol tcp syn-sent`
- `system conntrack timeout custom ipv6 rule <v> protocol tcp time-wait`
- `system conntrack timeout custom ipv6 rule <v> protocol udp unreplied`
- `system conntrack timeout custom ipv6 rule <v> source port`
- `system console device <v>`
- `system console device <v> kernel`
- `system console device <v> speed`
- `system console powersave`
- `system flow-accounting enable-egress`
- `system flow-accounting netflow active-timeout`
- `system flow-accounting netflow inactive-timeout`
- `system flow-accounting netflow max-flows`
- `system flow-accounting netflow sampling-rate`
- `system flow-accounting netflow server <v> source-address`
- `system flow-accounting vrf`
- `system frr bmp`
- `system frr descriptors`
- `system frr irdp`
- `system frr profile`
- `system frr snmp isisd`
- `system frr snmp ldpd`
- `system frr snmp ospf6d`
- `system frr snmp ospfd`
- `system frr snmp ripd`
- `system frr snmp zebra`
- `system host-name`
- `system ip disable-forwarding`
- `system ip import-table <v> route-map`
- `system ip multipath ignore-unreachable-nexthops`
- `system ip nht no-resolve-via-default`
- `system ip tcp mss base`
- `system ip tcp mss floor`
- `system ipv6 disable-forwarding`
- `system ipv6 multipath layer4-hashing`
- `system ipv6 neighbor table-size`
- `system ipv6 nht no-resolve-via-default`
- `system ipv6 protocol <v>`
- `system ipv6 protocol <v> route-map`
- `system ipv6 strict-dad`
- `system lcd device`
- `system lcd model`
- `system login banner post-login`
- `system login radius security-mode`
- `system login radius server <v> disable`
- `system login radius server <v> port`
- `system login radius server <v> timeout`
- `system login radius source-address`
- `system login radius vrf`
- `system login tacacs security-mode`
- `system login tacacs server <v>`
- `system login tacacs server <v> disable`
- `system login tacacs server <v> key`
- `system login tacacs server <v> port`
- `system login tacacs source-address`
- `system login tacacs timeout`
- `system login tacacs vrf`
- `system login user <v> authentication otp rate-limit`
- `system login user <v> authentication otp rate-time`
- `system login user <v> authentication otp window-size`
- `system login user <v> authentication principal`
- `system login user <v> home-directory`
- `system logs logrotate atop max-size`
- `system logs logrotate atop rotate`
- `system logs logrotate messages max-size`
- `system logs logrotate messages rotate`
- `system name-server`
- `system option ctrl-alt-delete`
- `system option disable-usb-autosuspend`
- `system option fips`
- `system option http-client source-address`
- `system option http-client source-interface`
- `system option kdump dump-path`
- `system option kdump memory`
- `system option kernel amd-pstate-driver`
- `system option kernel cpu disable-nmi-watchdog`
- `system option kernel cpu isolate-cpus`
- `system option kernel cpu nohz-full`
- `system option kernel cpu rcu-no-cbs`
- `system option kernel debug wireguard`
- `system option kernel disable-hpet`
- `system option kernel disable-mce`
- `system option kernel disable-mitigations`
- `system option kernel disable-power-saving`
- `system option kernel disable-softlockup`
- `system option kernel memory default-hugepage-size`
- `system option kernel memory disable-numa-balancing`
- `system option kernel memory hugepage-size <v>`
- `system option kernel memory hugepage-size <v> hugepage-count`
- `system option performance`
- `system option reboot-on-panic`
- `system option reboot-on-upgrade-failure`
- `system option resource-limits max-map-count`
- `system option resource-limits shmmax`
- `system option root-partition-auto-resize`
- `system option ssh-client source-address`
- `system option ssh-client source-interface`
- `system option startup-beep`
- `system option time-format`
- `system sflow agent-address`
- `system sflow agent-interface`
- `system sflow drop-monitor-limit`
- `system sflow enable-egress`
- `system sflow sampling-rate`
- `system sflow server <v> port`
- `system sflow vpp`
- `system sflow vrf`
- `system syslog local facility <v> level`
- `system syslog marker disable`
- `system syslog remote <v> format octet-counted`
- `system syslog remote <v> source-address`
- `system syslog remote <v> tls auth-mode`
- `system syslog remote <v> tls ca-certificate`
- `system syslog remote <v> tls certificate`
- `system syslog remote <v> tls permitted-peer`
- `system syslog remote <v> vrf`
- `system update-check auto-check`
- `system watchdog reboot-timeout`
- `system watchdog shutdown-timeout`

</details>

<details>

<summary>VPP: 108 never tested</summary>

- `vpp acl ip interface <v>`
- `vpp acl ip interface <v> input acl-tag <v>`
- `vpp acl ip interface <v> input acl-tag <v> tag-name`
- `vpp acl ip interface <v> output acl-tag <v>`
- `vpp acl ip interface <v> output acl-tag <v> tag-name`
- `vpp acl ip tag-name <v>`
- `vpp acl ip tag-name <v> description`
- `vpp acl ip tag-name <v> rule <v>`
- `vpp acl ip tag-name <v> rule <v> action`
- `vpp acl ip tag-name <v> rule <v> description`
- `vpp acl ip tag-name <v> rule <v> destination port`
- `vpp acl ip tag-name <v> rule <v> destination prefix`
- `vpp acl ip tag-name <v> rule <v> protocol`
- `vpp acl ip tag-name <v> rule <v> source port`
- `vpp acl ip tag-name <v> rule <v> source prefix`
- `vpp acl ip tag-name <v> rule <v> tcp-flags is-not-set`
- `vpp acl ip tag-name <v> rule <v> tcp-flags is-set`
- `vpp acl mac interface <v>`
- `vpp acl mac interface <v> tag-name`
- `vpp acl mac tag-name <v>`
- `vpp acl mac tag-name <v> description`
- `vpp acl mac tag-name <v> rule <v>`
- `vpp acl mac tag-name <v> rule <v> action`
- `vpp acl mac tag-name <v> rule <v> description`
- `vpp acl mac tag-name <v> rule <v> mac-address`
- `vpp acl mac tag-name <v> rule <v> mac-mask`
- `vpp acl mac tag-name <v> rule <v> prefix`
- `vpp ipfix active-timeout`
- `vpp ipfix collector <v>`
- `vpp ipfix collector <v> path-mtu`
- `vpp ipfix collector <v> port`
- `vpp ipfix collector <v> source-address`
- `vpp ipfix collector <v> template-interval`
- `vpp ipfix collector <v> udp-checksum`
- `vpp ipfix flowprobe-record`
- `vpp ipfix inactive-timeout`
- `vpp ipfix interface <v>`
- `vpp ipfix interface <v> direction`
- `vpp ipfix interface <v> flow-variant`
- `vpp nat cgnat exclude rule <v>`
- `vpp nat cgnat exclude rule <v> description`
- `vpp nat cgnat exclude rule <v> local-address`
- `vpp nat cgnat exclude rule <v> local-port`
- `vpp nat cgnat exclude rule <v> protocol`
- `vpp nat cgnat interface inside`
- `vpp nat cgnat interface outside`
- `vpp nat cgnat rule <v>`
- `vpp nat cgnat rule <v> description`
- `vpp nat cgnat rule <v> inside-prefix`
- `vpp nat cgnat rule <v> outside-prefix`
- `vpp nat cgnat timeout icmp`
- `vpp nat cgnat timeout tcp-established`
- `vpp nat cgnat timeout tcp-transitory`
- `vpp nat cgnat timeout udp`
- `vpp nat nat44 address-pool translation address`
- `vpp nat nat44 address-pool translation interface`
- `vpp nat nat44 address-pool twice-nat address`
- `vpp nat nat44 address-pool twice-nat interface`
- `vpp nat nat44 exclude rule <v>`
- `vpp nat nat44 exclude rule <v> description`
- `vpp nat nat44 exclude rule <v> external-interface`
- `vpp nat nat44 exclude rule <v> local-address`
- `vpp nat nat44 exclude rule <v> local-port`
- `vpp nat nat44 exclude rule <v> protocol`
- `vpp nat nat44 interface inside`
- `vpp nat nat44 interface outside`
- `vpp nat nat44 session-limit`
- `vpp nat nat44 static rule <v>`
- `vpp nat nat44 static rule <v> description`
- `vpp nat nat44 static rule <v> external address`
- `vpp nat nat44 static rule <v> external port`
- `vpp nat nat44 static rule <v> local address`
- `vpp nat nat44 static rule <v> local port`
- `vpp nat nat44 static rule <v> options out-to-in-only`
- `vpp nat nat44 static rule <v> options self-twice-nat`
- `vpp nat nat44 static rule <v> options twice-nat`
- `vpp nat nat44 static rule <v> options twice-nat-address`
- `vpp nat nat44 static rule <v> protocol`
- `vpp nat nat44 timeout icmp`
- `vpp nat nat44 timeout tcp-established`
- `vpp nat nat44 timeout tcp-transitory`
- `vpp nat nat44 timeout udp`
- `vpp settings allow-unsupported-nics`
- `vpp settings ignore-kernel-routes`
- `vpp settings interface <v>`
- `vpp settings interface <v> num-rx-desc`
- `vpp settings interface <v> num-rx-queues`
- `vpp settings interface <v> num-tx-desc`
- `vpp settings interface <v> num-tx-queues`
- `vpp settings interface-rx-mode`
- `vpp settings ipsec-acceleration`
- `vpp settings logging default-level`
- `vpp settings poll-sleep-usec`
- `vpp settings resource-allocation buffers buffers-per-numa`
- `vpp settings resource-allocation buffers data-size`
- `vpp settings resource-allocation buffers page-size`
- `vpp settings resource-allocation cpu-cores`
- `vpp settings resource-allocation ipv6 hash-buckets`
- `vpp settings resource-allocation ipv6 heap-size`
- `vpp settings resource-allocation mac-limit`
- `vpp settings resource-allocation memory main-heap-page-size`
- `vpp settings resource-allocation memory main-heap-size`
- `vpp settings resource-allocation memory physmem-max-size`
- `vpp settings resource-allocation memory stats page-size`
- `vpp settings resource-allocation memory stats per-node-counters`
- `vpp settings resource-allocation memory stats size`
- `vpp sflow header-bytes`
- `vpp sflow interface`

</details>

## Not covered

"7 of 27 places" means that 7 of all places where VyOS has the option are undecided.

<details>

<summary>Interfaces: 0 undecided</summary>

With a reason:

- Left out: `interfaces ethernet <v> hw-id`, `interfaces wireless <v> hw-id` (2 places). VyOS sets it itself, to recognize the network card.

</details>

<details>

<summary>Protocols: 0 undecided</summary>

With a reason:

- Left out: `protocols ospf area <v> area-type normal` (1 place). This is the default. The form sets nothing for a normal area.
- No page yet: `protocols babel **`, `protocols bfd **`, `protocols failover **`, `protocols igmp-proxy **`, `protocols isis **`, `protocols mpls **`, `protocols openfabric **`, `protocols pim **`, `protocols pim6 **`, `protocols rip **`, `protocols ripng **`, `protocols rpki **`, `protocols segment-routing **`, `protocols traffic-engineering **` (507 places). RIP, IS-IS, BFD profiles, multicast, MPLS, RPKI and other protocols have no page.
- No page yet: `protocols bgp * <v> address-family * addpath-tx-all`, `protocols bgp * <v> address-family * addpath-tx-per-as`, `protocols bgp * <v> address-family * allowas-in **`, `protocols bgp * <v> address-family * as-override`, `protocols bgp * <v> address-family * attribute-unchanged **`, `protocols bgp * <v> address-family * capability **`, `protocols bgp * <v> address-family * conditionally-advertise **`, `protocols bgp * <v> address-family * default-originate **`, `protocols bgp * <v> address-family * disable-send-community **`, `protocols bgp * <v> address-family * distribute-list **`, `protocols bgp * <v> address-family * filter-list **`, `protocols bgp * <v> address-family * maximum-prefix-out`, `protocols bgp * <v> address-family * nexthop-self force`, `protocols bgp * <v> address-family * prefix-list **`, `protocols bgp * <v> address-family * remove-private-as all`, `protocols bgp * <v> address-family * route-map **`, `protocols bgp * <v> address-family * route-reflector-client`, `protocols bgp * <v> address-family * route-server-client`, `protocols bgp * <v> address-family * unsuppress-map`, `protocols bgp * <v> address-family * weight`, `protocols bgp * <v> address-family ipv6-unicast nexthop-local **`, `protocols bgp * <v> bfd **`, `protocols bgp * <v> capability **`, `protocols bgp * <v> disable-capability-negotiation`, `protocols bgp * <v> disable-connected-check`, `protocols bgp * <v> graceful-restart`, `protocols bgp * <v> local-as <v> **`, `protocols bgp * <v> local-role <v> **`, `protocols bgp * <v> override-capability`, `protocols bgp * <v> path-attribute **`, `protocols bgp * <v> port`, `protocols bgp * <v> solo`, `protocols bgp * <v> ttl-security **`, `protocols bgp neighbor <v> advertisement-interval`, `protocols bgp neighbor <v> enforce-first-as`, `protocols bgp neighbor <v> interface source-interface`, `protocols bgp neighbor <v> strict-capability-match`, `protocols bgp neighbor <v> timers **` (487 places). Route maps, prefix lists and less common options of a BGP neighbor or peer group are only in the Config Tree.
- No page yet: `protocols bgp * <v> address-family ipv4-labeled-unicast **`, `protocols bgp * <v> address-family ipv4-vpn **`, `protocols bgp * <v> address-family ipv6-labeled-unicast **`, `protocols bgp * <v> address-family ipv6-vpn **`, `protocols bgp * <v> address-family l2vpn-evpn **`, `protocols bgp * <v> address-family link-state`, `protocols bgp address-family ipv4-flowspec **`, `protocols bgp address-family ipv4-labeled-unicast **`, `protocols bgp address-family ipv4-multicast **`, `protocols bgp address-family ipv4-vpn **`, `protocols bgp address-family ipv6-flowspec **`, `protocols bgp address-family ipv6-labeled-unicast **`, `protocols bgp address-family ipv6-multicast **`, `protocols bgp address-family ipv6-vpn **`, `protocols bgp address-family l2vpn-evpn **`, `protocols bgp neighbor <v> address-family ipv4-flowspec **`, `protocols bgp neighbor <v> address-family ipv4-multicast **`, `protocols bgp neighbor <v> address-family ipv6-flowspec **`, `protocols bgp neighbor <v> address-family ipv6-multicast **` (426 places). The BGP pages only have the address families IPv4 and IPv6 unicast.
- No page yet: `protocols bgp address-family * aggregate-address <v> **`, `protocols bgp address-family * distance **`, `protocols bgp address-family * export **`, `protocols bgp address-family * import **`, `protocols bgp address-family * label **`, `protocols bgp address-family * maximum-paths **`, `protocols bgp address-family * network <v> route-map`, `protocols bgp address-family * nexthop **`, `protocols bgp address-family * rd **`, `protocols bgp address-family * redistribute * route-map`, `protocols bgp address-family * redistribute table <v> **`, `protocols bgp address-family * route-map **`, `protocols bgp address-family * route-target **`, `protocols bgp address-family * sid **`, `protocols bgp address-family ipv4-unicast network <v> backdoor`, `protocols bgp address-family ipv6-unicast network <v> path-limit` (112 places). Route maps, summaries, distances and the VPN options of BGP are only in the Config Tree.
- No page yet: `protocols bgp bmp **`, `protocols bgp interface <v> **`, `protocols bgp listen **`, `protocols bgp parameters allow-martian-nexthop`, `protocols bgp parameters always-compare-med`, `protocols bgp parameters as-notation`, `protocols bgp parameters bestpath **`, `protocols bgp parameters cluster-id`, `protocols bgp parameters conditional-advertisement **`, `protocols bgp parameters confederation **`, `protocols bgp parameters dampening **`, `protocols bgp parameters default **`, `protocols bgp parameters deterministic-med`, `protocols bgp parameters disable-ebgp-connected-route-check`, `protocols bgp parameters distance **`, `protocols bgp parameters ebgp-requires-policy`, `protocols bgp parameters fast-convergence`, `protocols bgp parameters graceful-restart **`, `protocols bgp parameters graceful-shutdown`, `protocols bgp parameters input-queue-limit`, `protocols bgp parameters labeled-unicast`, `protocols bgp parameters log-neighbor-changes`, `protocols bgp parameters minimum-holdtime`, `protocols bgp parameters network-import-check`, `protocols bgp parameters no-client-to-client-reflection`, `protocols bgp parameters no-fast-external-failover`, `protocols bgp parameters no-hard-administrative-reset`, `protocols bgp parameters no-ipv6-auto-ra`, `protocols bgp parameters no-suppress-duplicates`, `protocols bgp parameters output-queue-limit`, `protocols bgp parameters reject-as-sets`, `protocols bgp parameters route-reflector-allow-outbound-policy`, `protocols bgp parameters shutdown`, `protocols bgp parameters suppress-fib-pending`, `protocols bgp parameters tcp-keepalive **`, `protocols bgp parameters update-delay **`, `protocols bgp sid **`, `protocols bgp srv6 **`, `protocols bgp timers **` (74 places). Most global parameters of BGP are only in the Config Tree.
- No page yet: `protocols ospf access-list <v> **`, `protocols ospf aggregation **`, `protocols ospf area <v> export-list`, `protocols ospf area <v> import-list`, `protocols ospf area <v> shortcut`, `protocols ospf area <v> virtual-link <v> **`, `protocols ospf capability **`, `protocols ospf compatible **`, `protocols ospf default-information originate route-map`, `protocols ospf graceful-restart **`, `protocols ospf interface <v> bandwidth`, `protocols ospf interface <v> bfd profile`, `protocols ospf interface <v> hello-multiplier`, `protocols ospf interface <v> ldp-sync **`, `protocols ospf interface <v> passive disable`, `protocols ospf interface <v> retransmit-interval`, `protocols ospf interface <v> retransmit-window`, `protocols ospf interface <v> transmit-delay`, `protocols ospf ldp-sync **`, `protocols ospf log-adjacency-changes **`, `protocols ospf max-metric **`, `protocols ospf maximum-paths`, `protocols ospf mpls-te **`, `protocols ospf neighbor <v> **`, `protocols ospf parameters abr-type`, `protocols ospf parameters opaque-lsa`, `protocols ospf parameters rfc1583-compatibility`, `protocols ospf passive-interface`, `protocols ospf redistribute * route-map`, `protocols ospf redistribute table <v> **`, `protocols ospf refresh **`, `protocols ospf segment-routing **`, `protocols ospf summary-address <v> **`, `protocols ospf timers **`, `protocols ospfv3 area <v> export-list`, `protocols ospfv3 area <v> import-list`, `protocols ospfv3 area <v> range <v> advertise`, `protocols ospfv3 default-information originate route-map`, `protocols ospfv3 graceful-restart **`, `protocols ospfv3 interface <v> bfd profile`, `protocols ospfv3 interface <v> ifmtu`, `protocols ospfv3 interface <v> instance-id`, `protocols ospfv3 interface <v> retransmit-interval`, `protocols ospfv3 interface <v> transmit-delay`, `protocols ospfv3 log-adjacency-changes **`, `protocols ospfv3 redistribute * route-map` (99 places). Virtual links, route maps, summaries, timers and less common options of OSPF are only in the Config Tree.
- No page yet: `protocols static arp **`, `protocols static mroute <v> **`, `protocols static neighbor-proxy **` (15 places). Static ARP entries, multicast routes and neighbor proxies are only in the Config Tree.
- No page yet: `vrf name <v> protocols **` (1219 places). The routes and routing protocols of a VRF are only in the Config Tree.

</details>

<details>

<summary>QoS: 8 undecided</summary>

With a reason:

- No page yet: `qos policy cake <v> flow-isolation nat` (1 place). Older versions have the option to look behind NAT under this name. The page only knows the newer name.

Undecided:

- `qos policy cake <v> flow-isolation blind` (in 2026.03, 2026.02, 2025.11)
- `qos policy cake <v> flow-isolation dst-host` (in 2026.03, 2026.02, 2025.11)
- `qos policy cake <v> flow-isolation dual-dst-host` (in 2026.03, 2026.02, 2025.11)
- `qos policy cake <v> flow-isolation dual-src-host` (in 2026.03, 2026.02, 2025.11)
- `qos policy cake <v> flow-isolation flow` (in 2026.03, 2026.02, 2025.11)
- `qos policy cake <v> flow-isolation host` (in 2026.03, 2026.02, 2025.11)
- `qos policy cake <v> flow-isolation src-host` (in 2026.03, 2026.02, 2025.11)
- `qos policy cake <v> flow-isolation triple-isolate` (in 2026.03, 2026.02, 2025.11)

</details>

<details>

<summary>Firewall: 0 undecided</summary>

With a reason:

- Left out: `firewall * output filter rule <v> synproxy **` (4 places). It protects servers from floods of new connections, and has no use for packets that the router sends itself.
- Left out: `firewall * output raw rule <v> * group mac-group`, `firewall * output raw rule <v> * mac-address`, `firewall * output raw rule <v> * mac-address-mask` (12 places). What the router sends itself has no MAC address yet at this point.
- Left out: `firewall * output raw rule <v> fragment **` (4 places). What the router sends itself isn't split into fragments yet at this point.
- Left out: `firewall * output raw rule <v> set connection-mark` (2 places). Only a packet with a tracked connection keeps the mark, and connections aren't tracked yet at this point.
- Left out: `firewall bridge * * rule <v> ipsec **` (20 places). VyOS accepts it in the configuration, but then can't load the rules.
- No page yet: `firewall ipv4 prerouting raw default-jump-target`, `firewall ipv6 prerouting raw default-jump-target` (2 places). The form only offers the default action jump for custom rulesets.

</details>

<details>

<summary>Policy: 0 undecided</summary>

With a reason:

- Left out: `policy * <v> rule <v> recent **` (4 places). VyOS accepts it in the configuration, but then can't load the rules.
- No page yet: `policy access-list <v> **`, `policy access-list6 <v> **` (21 places). Access lists are only in the Config Tree.
- No page yet: `policy route <v> rule <v> time monthdays`, `policy route <v> rule <v> time utc`, `policy route6 <v> rule <v> time monthdays`, `policy route6 <v> rule <v> time utc` (4 places). The days of a month and UTC times are only in the Config Tree.
- No page yet: `policy route-map <v> rule <v> continue`, `policy route-map <v> rule <v> match evpn **`, `policy route-map <v> rule <v> match extcommunity`, `policy route-map <v> rule <v> match interface`, `policy route-map <v> rule <v> match ip address access-list`, `policy route-map <v> rule <v> match ip address prefix-len`, `policy route-map <v> rule <v> match ip nexthop **`, `policy route-map <v> rule <v> match ip route-source **`, `policy route-map <v> rule <v> match ipv6 address access-list`, `policy route-map <v> rule <v> match ipv6 address prefix-len`, `policy route-map <v> rule <v> match ipv6 nexthop **`, `policy route-map <v> rule <v> match large-community **`, `policy route-map <v> rule <v> match origin`, `policy route-map <v> rule <v> match peer`, `policy route-map <v> rule <v> match rpki`, `policy route-map <v> rule <v> match rpki-extcommunity`, `policy route-map <v> rule <v> match source-peer`, `policy route-map <v> rule <v> match source-vrf`, `policy route-map <v> rule <v> set aggregator **`, `policy route-map <v> rule <v> set as-path prepend-last-as`, `policy route-map <v> rule <v> set atomic-aggregate`, `policy route-map <v> rule <v> set distance`, `policy route-map <v> rule <v> set evpn **`, `policy route-map <v> rule <v> set extcommunity **`, `policy route-map <v> rule <v> set ip-next-hop`, `policy route-map <v> rule <v> set ipv6-next-hop **`, `policy route-map <v> rule <v> set l3vpn-nexthop **`, `policy route-map <v> rule <v> set large-community **`, `policy route-map <v> rule <v> set metric-type`, `policy route-map <v> rule <v> set originator-id`, `policy route-map <v> rule <v> set src`, `policy route-map <v> rule <v> set table` (55 places). Less common matches and changes of route maps are only in the Config Tree.

</details>

<details>

<summary>Service: 0 undecided</summary>

With a reason:

- Left out: `service dhcp-server shared-network-name <v> subnet <v> range <v> option bootfile-name`, `service dhcp-server shared-network-name <v> subnet <v> range <v> option bootfile-server` (2 places). VyOS rejects it for a range. The form has it for the subnet, the network and client classes.
- Left out: `service snmp v3 * <v> * encrypted-password` (4 places). VyOS writes the hash itself. The form takes the password.
- No page yet: `service pppoe-server interface <v> vpp-cp` (1 place). VyOS 2025.11 has this option of the PPPoE server, newer versions do not.
- No page yet: `service salt-minion **` (6 places). The Salt minion has no page. VyOS 2026.11 has removed it.
- No page yet: `service ssh ciphers` (1 place). VyOS 2025.11 has the ciphers under this name. The page only knows the newer name.
- No page yet: `vrf name <v> service **` (303 places). The services in a VRF are only in the Config Tree.

</details>

<details>

<summary>System: 0 undecided</summary>

With a reason:

- Left out: `system login user <v> authentication encrypted-password` (1 place). VyOS writes the hash itself. The form takes the password.

</details>

<details>

<summary>VPP: 0 undecided</summary>

With a reason:

- No page yet: `vpp **` (186 places). On VyOS 2026.02 and 2025.11, the pages of VPP only say that they need VyOS 2026.03 or newer.

</details>
