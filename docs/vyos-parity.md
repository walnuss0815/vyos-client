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
| Interfaces | 3426 | 3416 | 322 | 10 | 0 | 0 |
| Protocols | 1602 | 1592 | 416 | 10 | 0 | 0 |
| Load Balancing | 115 | 115 | 36 | 0 | 0 | 0 |
| QoS | 314 | 314 | 48 | 0 | 0 | 0 |
| High Availability | 82 | 82 | 30 | 0 | 0 | 0 |
| Firewall | 1936 | 1892 | 188 | 42 | 2 | 0 |
| NAT | 141 | 141 | 75 | 0 | 0 | 0 |
| VPN | 435 | 435 | 152 | 0 | 0 | 0 |
| Policy | 332 | 324 | 104 | 4 | 4 | 0 |
| PKI | 37 | 37 | 24 | 0 | 0 | 0 |
| Service | 1105 | 1099 | 363 | 6 | 0 | 0 |
| Container | 71 | 71 | 42 | 0 | 0 | 0 |
| System | 365 | 364 | 100 | 1 | 0 | 0 |
| VPP | 108 | 108 | 0 | 0 | 0 | 0 |
| **Total** | 10069 | 9990 | 1900 | 73 | 6 | 0 |
| **Total without places** | 5328 | 5303 | 1716 | 21 | 4 | 0 |

### 2026.11

| Area | Options | Covered | Tested | Left out | No page yet | Undecided |
| --- | --- | --- | --- | --- | --- | --- |
| Interfaces | 3418 | 3408 | 322 | 10 | 0 | 0 |
| Protocols | 1581 | 1571 | 407 | 10 | 0 | 0 |
| Load Balancing | 115 | 115 | 36 | 0 | 0 | 0 |
| QoS | 312 | 312 | 48 | 0 | 0 | 0 |
| High Availability | 82 | 82 | 30 | 0 | 0 | 0 |
| Firewall | 1932 | 1888 | 186 | 42 | 2 | 0 |
| NAT | 141 | 141 | 75 | 0 | 0 | 0 |
| VPN | 428 | 428 | 145 | 0 | 0 | 0 |
| Policy | 332 | 324 | 104 | 4 | 4 | 0 |
| PKI | 37 | 37 | 24 | 0 | 0 | 0 |
| Service | 1051 | 1045 | 318 | 6 | 0 | 0 |
| Container | 71 | 71 | 42 | 0 | 0 | 0 |
| System | 361 | 360 | 97 | 1 | 0 | 0 |
| VPP | 108 | 108 | 0 | 0 | 0 | 0 |
| **Total** | 9969 | 9890 | 1834 | 73 | 6 | 0 |
| **Total without places** | 5234 | 5209 | 1650 | 21 | 4 | 0 |

### 2026.03

| Area | Options | Covered | Tested | Left out | No page yet | Undecided |
| --- | --- | --- | --- | --- | --- | --- |
| Interfaces | 3366 | 3353 | 315 | 13 | 0 | 0 |
| Protocols | 1563 | 1552 | 399 | 11 | 0 | 0 |
| Load Balancing | 110 | 110 | 35 | 0 | 0 | 0 |
| QoS | 319 | 319 | 49 | 0 | 0 | 0 |
| High Availability | 79 | 79 | 29 | 0 | 0 | 0 |
| Firewall | 1817 | 1777 | 180 | 38 | 2 | 0 |
| NAT | 141 | 141 | 75 | 0 | 0 | 0 |
| VPN | 414 | 414 | 141 | 0 | 0 | 0 |
| Policy | 327 | 319 | 104 | 4 | 4 | 0 |
| PKI | 37 | 37 | 24 | 0 | 0 | 0 |
| Service | 967 | 955 | 298 | 6 | 6 | 0 |
| Container | 68 | 68 | 39 | 0 | 0 | 0 |
| System | 308 | 307 | 89 | 1 | 0 | 0 |
| VPP | 107 | 107 | 0 | 0 | 0 | 0 |
| **Total** | 9623 | 9538 | 1777 | 73 | 12 | 0 |
| **Total without places** | 5042 | 5009 | 1596 | 23 | 10 | 0 |

### 2026.02

| Area | Options | Covered | Tested | Left out | No page yet | Undecided |
| --- | --- | --- | --- | --- | --- | --- |
| Interfaces | 3301 | 3288 | 315 | 13 | 0 | 0 |
| Protocols | 1551 | 1540 | 396 | 11 | 0 | 0 |
| Load Balancing | 110 | 110 | 35 | 0 | 0 | 0 |
| QoS | 319 | 319 | 49 | 0 | 0 | 0 |
| High Availability | 79 | 79 | 29 | 0 | 0 | 0 |
| Firewall | 1817 | 1777 | 180 | 38 | 2 | 0 |
| NAT | 141 | 141 | 75 | 0 | 0 | 0 |
| VPN | 404 | 404 | 133 | 0 | 0 | 0 |
| Policy | 327 | 319 | 104 | 4 | 4 | 0 |
| PKI | 37 | 37 | 24 | 0 | 0 | 0 |
| Service | 956 | 944 | 290 | 6 | 6 | 0 |
| Container | 68 | 68 | 39 | 0 | 0 | 0 |
| System | 308 | 307 | 89 | 1 | 0 | 0 |
| VPP | 179 | 0 | 0 | 0 | 179 | 0 |
| **Total** | 9597 | 9333 | 1758 | 73 | 191 | 0 |
| **Total without places** | 5077 | 4865 | 1577 | 23 | 189 | 0 |

### 2025.11

| Area | Options | Covered | Tested | Left out | No page yet | Undecided |
| --- | --- | --- | --- | --- | --- | --- |
| Interfaces | 3264 | 3251 | 311 | 13 | 0 | 0 |
| Protocols | 1540 | 1529 | 387 | 11 | 0 | 0 |
| Load Balancing | 110 | 110 | 35 | 0 | 0 | 0 |
| QoS | 319 | 319 | 49 | 0 | 0 | 0 |
| High Availability | 79 | 79 | 29 | 0 | 0 | 0 |
| Firewall | 1813 | 1773 | 176 | 38 | 2 | 0 |
| NAT | 131 | 131 | 74 | 0 | 0 | 0 |
| VPN | 402 | 402 | 132 | 0 | 0 | 0 |
| Policy | 327 | 319 | 104 | 4 | 4 | 0 |
| PKI | 37 | 37 | 24 | 0 | 0 | 0 |
| Service | 948 | 935 | 285 | 6 | 7 | 0 |
| Container | 64 | 64 | 37 | 0 | 0 | 0 |
| System | 304 | 303 | 89 | 1 | 0 | 0 |
| VPP | 174 | 0 | 0 | 0 | 174 | 0 |
| **Total** | 9512 | 9252 | 1732 | 73 | 187 | 0 |
| **Total without places** | 5001 | 4793 | 1553 | 23 | 185 | 0 |

## Hidden in a version

The app only shows what the router has. These options have a field, but the version lacks them, so the app hides the field there.

<details>

<summary>rolling: 14 hidden (15 places)</summary>

**Interfaces**

- `interfaces wireless <v> security wpa passphrase`

**Protocols**

- `protocols ospf parameters rfc1583-compatibility` (2 places)

**QoS**

- `qos policy cake <v> flow-isolation blind`
- `qos policy cake <v> flow-isolation dst-host`
- `qos policy cake <v> flow-isolation dual-dst-host`
- `qos policy cake <v> flow-isolation dual-src-host`
- `qos policy cake <v> flow-isolation flow`
- `qos policy cake <v> flow-isolation host`
- `qos policy cake <v> flow-isolation nat`
- `qos policy cake <v> flow-isolation src-host`
- `qos policy cake <v> flow-isolation triple-isolate`

**High Availability**

- `high-availability vrrp snmp`

**Service**

- `service ssh ciphers`

**System**

- `system config-management commit-archive location`

</details>

<details>

<summary>2026.11: 108 hidden (115 places)</summary>

**Interfaces**

- `interfaces ethernet <v> switchdev`
- `interfaces openvpn <v> ip-version`
- `interfaces wireless <v> security wpa passphrase`

**Protocols**

- `protocols bgp address-family ipv6-unicast redistribute table <v>` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute table <v> metric` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute table <v> route-map` (2 places)
- `protocols bgp bmp target <v> source-interface` (2 places)
- `protocols bgp neighbor <v> address-family link-state` (2 places)
- `protocols bgp peer-group <v> address-family link-state` (2 places)
- `protocols ospf parameters rfc1583-compatibility` (2 places)
- `protocols segment-routing traffic-engineering database-import-protocol isis`
- `protocols segment-routing traffic-engineering database-import-protocol ospf`
- `protocols segment-routing traffic-engineering segment-list <v>`
- `protocols segment-routing traffic-engineering segment-list <v> index <v>`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> mpls label`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai adjacency ipv4 destination-identifier`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai adjacency ipv4 source-identifier`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai adjacency ipv6 destination-identifier`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai adjacency ipv6 source-identifier`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv4 prefix-identifier <v>`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv4 prefix-identifier <v> algorithm spf`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv4 prefix-identifier <v> algorithm strict-spf`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv6 prefix-identifier <v>`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv6 prefix-identifier <v> algorithm spf`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv6 prefix-identifier <v> algorithm strict-spf`

**QoS**

- `qos policy cake <v> ack-filter aggressive`
- `qos policy cake <v> flow-isolation blind`
- `qos policy cake <v> flow-isolation dst-host`
- `qos policy cake <v> flow-isolation dual-dst-host`
- `qos policy cake <v> flow-isolation dual-src-host`
- `qos policy cake <v> flow-isolation flow`
- `qos policy cake <v> flow-isolation host`
- `qos policy cake <v> flow-isolation nat`
- `qos policy cake <v> flow-isolation src-host`
- `qos policy cake <v> flow-isolation triple-isolate`
- `qos policy cake <v> no-split-gso`

**High Availability**

- `high-availability vrrp snmp`

**Firewall**

- `firewall global-options geoip source-address`
- `firewall global-options geoip vrf`
- `firewall global-options state-policy offload offload-target`
- `firewall group remote-group <v> interval`

**VPN**

- `vpn ipsec options dos-protection block-threshold`
- `vpn ipsec options dos-protection cookie-threshold`
- `vpn ipsec options dos-protection cookie-threshold-per-peer`
- `vpn ipsec options dos-protection half-open-timeout`
- `vpn ipsec options dos-protection init-limit-half-open`
- `vpn ipsec options dos-protection init-limit-job-load`
- `vpn ipsec options threads`

**Service**

- `service config-sync exclude-path`
- `service dns forwarding minimum-ttl-override`
- `service dns forwarding nothing-below-nxdomain`
- `service dns forwarding ttl-percent`
- `service https api rest authentication expiration`
- `service https api rest authentication oidc audience`
- `service https api rest authentication oidc issuer`
- `service https api rest authentication oidc jwks-url`
- `service https api rest authentication secret-length`
- `service https certificates verify-client`
- `service monitoring telegraf prometheus input <v>`
- `service monitoring telegraf prometheus input <v> insecure`
- `service monitoring telegraf prometheus input <v> password`
- `service monitoring telegraf prometheus input <v> url`
- `service monitoring telegraf prometheus input <v> username`
- `service ssh ciphers`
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

**System**

- `system config-management commit-archive location`
- `system login operator-group <v>`
- `system login operator-group <v> command-policy allow`
- `system login user <v> operator group`
- `system option fips`

</details>

<details>

<summary>2026.03: 318 hidden (467 places)</summary>

**Interfaces**

- `interfaces bridge <v> member interface <v> disable-learning`
- `interfaces ethernet <v> offload rx`
- `interfaces ethernet <v> switchdev`
- `interfaces openvpn <v> ip-version`
- `interfaces openvpn <v> mtu`
- `interfaces pseudo-ethernet <v> anycast-gateway`
- `interfaces vpp loopback <v> mac`
- `interfaces vxlan <v> gbp`
- `interfaces wireless <v> security wpa password`

**Protocols**

- `protocols bgp address-family ipv6-unicast redistribute table <v>` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute table <v> metric` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute table <v> route-map` (2 places)
- `protocols bgp address-family ipv6-unicast route-map vrf import` (2 places)
- `protocols bgp bmp target <v> source-interface` (2 places)
- `protocols bgp interface <v> mpls l3vpn-multi-domain-switching` (2 places)
- `protocols bgp neighbor <v> address-family link-state` (2 places)
- `protocols bgp neighbor <v> bfd strict hold-time` (2 places)
- `protocols bgp parameters as-notation` (2 places)
- `protocols bgp parameters input-queue-limit`
- `protocols bgp parameters output-queue-limit`
- `protocols bgp parameters update-delay establish-wait` (2 places)
- `protocols bgp parameters update-delay max-delay` (2 places)
- `protocols bgp peer-group <v> address-family link-state` (2 places)
- `protocols bgp peer-group <v> bfd strict hold-time` (2 places)
- `protocols isis distribute link-state` (2 places)
- `protocols ospf compatible rfc1583` (2 places)
- `protocols ospf compatible rfc7474` (2 places)
- `protocols segment-routing traffic-engineering database-import-protocol isis`
- `protocols segment-routing traffic-engineering database-import-protocol ospf`
- `protocols segment-routing traffic-engineering segment-list <v>`
- `protocols segment-routing traffic-engineering segment-list <v> index <v>`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> mpls label`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai adjacency ipv4 destination-identifier`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai adjacency ipv4 source-identifier`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai adjacency ipv6 destination-identifier`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai adjacency ipv6 source-identifier`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv4 prefix-identifier <v>`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv4 prefix-identifier <v> algorithm spf`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv4 prefix-identifier <v> algorithm strict-spf`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv6 prefix-identifier <v>`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv6 prefix-identifier <v> algorithm spf`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv6 prefix-identifier <v> algorithm strict-spf`
- `protocols static route <v> blackhole disable` (2 places)
- `protocols static route <v> reject disable` (2 places)
- `protocols static route6 <v> blackhole disable` (2 places)
- `protocols static route6 <v> reject disable` (2 places)
- `protocols static table <v> route <v> blackhole disable`
- `protocols static table <v> route <v> reject disable`
- `protocols static table <v> route6 <v> blackhole disable`
- `protocols static table <v> route6 <v> reject disable`

**Load Balancing**

- `load-balancing haproxy backend <v> http-server-close`
- `load-balancing haproxy backend <v> ssl checks-only`
- `load-balancing haproxy backend <v> timeout tunnel`
- `load-balancing haproxy timeout tunnel`
- `load-balancing wan only-default-route`

**QoS**

- `qos policy cake <v> ack-filter aggressive`
- `qos policy cake <v> flow-isolation`
- `qos policy cake <v> flow-isolation-nat`
- `qos policy cake <v> no-split-gso`

**High Availability**

- `high-availability vrrp group <v> health-check timeout`
- `high-availability vrrp snmp trap`
- `high-availability vrrp sync-group <v> health-check timeout`
- `service conntrack-sync purge-timeout`

**Firewall**

- `firewall <v> disable-conntrack` (6 places)
- `firewall <v> rule <v> destination geoip asn` (12 places)
- `firewall <v> rule <v> destination mac-address-mask` (15 places)
- `firewall <v> rule <v> fib lookup` (12 places)
- `firewall <v> rule <v> fib match route-type` (12 places)
- `firewall <v> rule <v> last-used` (17 places)
- `firewall <v> rule <v> source geoip asn` (12 places)
- `firewall <v> rule <v> source mac-address-mask` (15 places)
- `firewall global-options geoip source-address`
- `firewall global-options geoip vrf`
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
- `firewall zone <v> default-firewall ipv6-name`
- `firewall zone <v> default-firewall name`

**VPN**

- `vpn ipsec esp-group <v> proposal <v> esn`
- `vpn ipsec ike-group <v> proposal <v> esn`
- `vpn ipsec options dos-protection block-threshold`
- `vpn ipsec options dos-protection cookie-threshold`
- `vpn ipsec options dos-protection cookie-threshold-per-peer`
- `vpn ipsec options dos-protection half-open-timeout`
- `vpn ipsec options dos-protection init-limit-half-open`
- `vpn ipsec options dos-protection init-limit-job-load`
- `vpn ipsec options threads`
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

**Policy**

- `policy route <v> rule <v> destination geoip asn`
- `policy route <v> rule <v> source geoip asn`
- `policy route-map <v> rule <v> match source-peer`
- `policy route6 <v> rule <v> destination geoip asn`
- `policy route6 <v> rule <v> source geoip asn`

**Service**

- `service config-sync exclude-path`
- `service dhcp-server client-class <v> hostname substring value` (2 places)
- `service dhcp-server client-class <v> hostname value` (2 places)
- `service dhcp-server client-class <v> option bootfile-name` (2 places)
- `service dhcp-server client-class <v> option bootfile-server` (2 places)
- `service dhcp-server client-class <v> option bootfile-size` (2 places)
- `service dhcp-server client-class <v> option captive-portal` (2 places)
- `service dhcp-server client-class <v> option capwap-controller` (2 places)
- `service dhcp-server client-class <v> option client-prefix-length` (2 places)
- `service dhcp-server client-class <v> option default-router` (2 places)
- `service dhcp-server client-class <v> option domain-name` (2 places)
- `service dhcp-server client-class <v> option domain-search` (2 places)
- `service dhcp-server client-class <v> option interface-mtu` (2 places)
- `service dhcp-server client-class <v> option ip-forwarding` (2 places)
- `service dhcp-server client-class <v> option ipv6-only-preferred` (2 places)
- `service dhcp-server client-class <v> option name-server` (2 places)
- `service dhcp-server client-class <v> option ntp-server` (2 places)
- `service dhcp-server client-class <v> option pop-server` (2 places)
- `service dhcp-server client-class <v> option server-identifier` (2 places)
- `service dhcp-server client-class <v> option smtp-server` (2 places)
- `service dhcp-server client-class <v> option static-route <v>` (2 places)
- `service dhcp-server client-class <v> option static-route <v> next-hop` (2 places)
- `service dhcp-server client-class <v> option tftp-server-name` (2 places)
- `service dhcp-server client-class <v> option time-offset` (2 places)
- `service dhcp-server client-class <v> option time-server` (2 places)
- `service dhcp-server client-class <v> option time-zone` (2 places)
- `service dhcp-server client-class <v> option vendor-option ubiquiti unifi-controller` (2 places)
- `service dhcp-server client-class <v> option wins-server` (2 places)
- `service dhcp-server client-class <v> option wpad-url` (2 places)
- `service dhcp-server client-class <v> vendor-class-id substring value` (2 places)
- `service dhcp-server client-class <v> vendor-class-id value` (2 places)
- `service dhcp-server log-level` (2 places)
- `service dhcpv6-server log-level` (2 places)
- `service dhcpv6-server shared-network-name <v> option time-zone` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> option time-zone` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option time-zone` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option time-zone` (2 places)
- `service dns forwarding minimum-ttl-override`
- `service dns forwarding nothing-below-nxdomain`
- `service dns forwarding options security-status-poll-domain`
- `service dns forwarding recursion-exclude-address`
- `service dns forwarding ttl-percent`
- `service https api rest authentication expiration`
- `service https api rest authentication oidc audience`
- `service https api rest authentication oidc issuer`
- `service https api rest authentication oidc jwks-url`
- `service https api rest authentication secret-length`
- `service https certificates verify-client`
- `service ipoe-server authentication radius message-authenticator include-access-request`
- `service ipoe-server authentication radius message-authenticator require-access-response`
- `service ipoe-server idle-timeout`
- `service ipoe-server lease-time`
- `service ipoe-server max-lease-time`
- `service ipoe-server rebind-time`
- `service ipoe-server renew-time`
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
- `service monitoring telegraf prometheus input <v>`
- `service monitoring telegraf prometheus input <v> insecure`
- `service monitoring telegraf prometheus input <v> password`
- `service monitoring telegraf prometheus input <v> url`
- `service monitoring telegraf prometheus input <v> username`
- `service monitoring zabbix-agent vrf`
- `service ntp local-stratum`
- `service ntp ptp port`
- `service ntp server <v> extfield-f323`
- `service ntp server <v> interleave`
- `service ntp server <v> maxpoll`
- `service ntp server <v> minpoll`
- `service ntp server <v> presend`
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
- `service ssh ciphers`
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

**Container**

- `container name <v> allow-host-cgroups`
- `container name <v> stop-timeout`
- `container name <v> tmpfs <v> chown`

**System**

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
- `system config-management commit-archive vrf`
- `system console device <v> kernel`
- `system frr watchfrr-timeout`
- `system login operator-group <v>`
- `system login operator-group <v> command-policy allow`
- `system login user <v> operator group`
- `system option fips`
- `system option kdump dump-path`
- `system option kdump memory`
- `system watchdog module`
- `system watchdog reboot-timeout`
- `system watchdog shutdown-timeout`
- `system watchdog timeout`

**VPP**

- `vpp settings resource-allocation memory stats per-node-counters`

</details>

<details>

<summary>2026.02: 474 hidden (632 places)</summary>

**Interfaces**

- `interfaces bridge <v> member interface <v> disable-learning`
- `interfaces ethernet <v> offload rx`
- `interfaces ethernet <v> switchdev`
- `interfaces openvpn <v> ip-version`
- `interfaces openvpn <v> mtu`
- `interfaces pseudo-ethernet <v> anycast-gateway`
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
- `interfaces vxlan <v> gbp`
- `interfaces wireless <v> security wpa password`

**Protocols**

- `protocols bgp address-family ipv6-unicast redistribute table <v>` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute table <v> metric` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute table <v> route-map` (2 places)
- `protocols bgp address-family ipv6-unicast route-map vrf import` (2 places)
- `protocols bgp bmp target <v> source-interface` (2 places)
- `protocols bgp interface <v> mpls l3vpn-multi-domain-switching` (2 places)
- `protocols bgp neighbor <v> address-family link-state` (2 places)
- `protocols bgp neighbor <v> bfd strict hold-time` (2 places)
- `protocols bgp parameters as-notation` (2 places)
- `protocols bgp parameters input-queue-limit`
- `protocols bgp parameters output-queue-limit`
- `protocols bgp parameters update-delay establish-wait` (2 places)
- `protocols bgp parameters update-delay max-delay` (2 places)
- `protocols bgp peer-group <v> address-family link-state` (2 places)
- `protocols bgp peer-group <v> bfd strict hold-time` (2 places)
- `protocols isis distribute link-state` (2 places)
- `protocols isis segment-routing srv6 interface` (2 places)
- `protocols isis segment-routing srv6 node-msd max-end-d` (2 places)
- `protocols isis segment-routing srv6 node-msd max-end-pop` (2 places)
- `protocols isis segment-routing srv6 node-msd max-h-encaps` (2 places)
- `protocols isis segment-routing srv6 node-msd max-segs-left` (2 places)
- `protocols ospf area <v> virtual-link <v> authentication null` (2 places)
- `protocols ospf compatible rfc1583` (2 places)
- `protocols ospf compatible rfc7474` (2 places)
- `protocols ospf interface <v> authentication null` (2 places)
- `protocols segment-routing srv6 encapsulation source-address`
- `protocols segment-routing traffic-engineering database-import-protocol isis`
- `protocols segment-routing traffic-engineering database-import-protocol ospf`
- `protocols segment-routing traffic-engineering segment-list <v>`
- `protocols segment-routing traffic-engineering segment-list <v> index <v>`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> mpls label`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai adjacency ipv4 destination-identifier`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai adjacency ipv4 source-identifier`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai adjacency ipv6 destination-identifier`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai adjacency ipv6 source-identifier`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv4 prefix-identifier <v>`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv4 prefix-identifier <v> algorithm spf`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv4 prefix-identifier <v> algorithm strict-spf`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv6 prefix-identifier <v>`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv6 prefix-identifier <v> algorithm spf`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv6 prefix-identifier <v> algorithm strict-spf`
- `protocols static route <v> blackhole disable` (2 places)
- `protocols static route <v> interface <v> segments` (2 places)
- `protocols static route <v> next-hop <v> segments` (2 places)
- `protocols static route <v> reject disable` (2 places)
- `protocols static route6 <v> blackhole disable` (2 places)
- `protocols static route6 <v> reject disable` (2 places)
- `protocols static table <v> route <v> blackhole disable`
- `protocols static table <v> route <v> interface <v> segments`
- `protocols static table <v> route <v> next-hop <v> segments`
- `protocols static table <v> route <v> reject disable`
- `protocols static table <v> route6 <v> blackhole disable`
- `protocols static table <v> route6 <v> reject disable`

**Load Balancing**

- `load-balancing haproxy backend <v> http-server-close`
- `load-balancing haproxy backend <v> ssl checks-only`
- `load-balancing haproxy backend <v> timeout tunnel`
- `load-balancing haproxy timeout tunnel`
- `load-balancing wan only-default-route`

**QoS**

- `qos policy cake <v> ack-filter aggressive`
- `qos policy cake <v> flow-isolation`
- `qos policy cake <v> flow-isolation-nat`
- `qos policy cake <v> no-split-gso`

**High Availability**

- `high-availability vrrp group <v> health-check timeout`
- `high-availability vrrp snmp trap`
- `high-availability vrrp sync-group <v> health-check timeout`
- `service conntrack-sync purge-timeout`

**Firewall**

- `firewall <v> disable-conntrack` (6 places)
- `firewall <v> rule <v> destination geoip asn` (12 places)
- `firewall <v> rule <v> destination mac-address-mask` (15 places)
- `firewall <v> rule <v> fib lookup` (12 places)
- `firewall <v> rule <v> fib match route-type` (12 places)
- `firewall <v> rule <v> last-used` (17 places)
- `firewall <v> rule <v> source geoip asn` (12 places)
- `firewall <v> rule <v> source mac-address-mask` (15 places)
- `firewall global-options geoip source-address`
- `firewall global-options geoip vrf`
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
- `firewall zone <v> default-firewall ipv6-name`
- `firewall zone <v> default-firewall name`

**VPN**

- `vpn ipsec authentication ppk <v>`
- `vpn ipsec authentication ppk <v> id`
- `vpn ipsec authentication ppk <v> secret`
- `vpn ipsec authentication ppk <v> secret-type`
- `vpn ipsec esp-group <v> proposal <v> esn`
- `vpn ipsec ike-group <v> proposal <v> esn`
- `vpn ipsec options dos-protection block-threshold`
- `vpn ipsec options dos-protection cookie-threshold`
- `vpn ipsec options dos-protection cookie-threshold-per-peer`
- `vpn ipsec options dos-protection half-open-timeout`
- `vpn ipsec options dos-protection init-limit-half-open`
- `vpn ipsec options dos-protection init-limit-job-load`
- `vpn ipsec options threads`
- `vpn ipsec remote-access connection <v> authentication ppk id`
- `vpn ipsec remote-access connection <v> authentication ppk required`
- `vpn ipsec remote-access connection <v> childless`
- `vpn ipsec site-to-site peer <v> authentication ppk id`
- `vpn ipsec site-to-site peer <v> authentication ppk required`
- `vpn ipsec site-to-site peer <v> childless`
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

**Policy**

- `policy route <v> rule <v> destination geoip asn`
- `policy route <v> rule <v> source geoip asn`
- `policy route-map <v> rule <v> match source-peer`
- `policy route6 <v> rule <v> destination geoip asn`
- `policy route6 <v> rule <v> source geoip asn`

**Service**

- `service config-sync exclude-path`
- `service dhcp-server client-class <v> hostname substring value` (2 places)
- `service dhcp-server client-class <v> hostname value` (2 places)
- `service dhcp-server client-class <v> option bootfile-name` (2 places)
- `service dhcp-server client-class <v> option bootfile-server` (2 places)
- `service dhcp-server client-class <v> option bootfile-size` (2 places)
- `service dhcp-server client-class <v> option captive-portal` (2 places)
- `service dhcp-server client-class <v> option capwap-controller` (2 places)
- `service dhcp-server client-class <v> option client-prefix-length` (2 places)
- `service dhcp-server client-class <v> option default-router` (2 places)
- `service dhcp-server client-class <v> option domain-name` (2 places)
- `service dhcp-server client-class <v> option domain-search` (2 places)
- `service dhcp-server client-class <v> option interface-mtu` (2 places)
- `service dhcp-server client-class <v> option ip-forwarding` (2 places)
- `service dhcp-server client-class <v> option ipv6-only-preferred` (2 places)
- `service dhcp-server client-class <v> option name-server` (2 places)
- `service dhcp-server client-class <v> option ntp-server` (2 places)
- `service dhcp-server client-class <v> option pop-server` (2 places)
- `service dhcp-server client-class <v> option server-identifier` (2 places)
- `service dhcp-server client-class <v> option smtp-server` (2 places)
- `service dhcp-server client-class <v> option static-route <v>` (2 places)
- `service dhcp-server client-class <v> option static-route <v> next-hop` (2 places)
- `service dhcp-server client-class <v> option tftp-server-name` (2 places)
- `service dhcp-server client-class <v> option time-offset` (2 places)
- `service dhcp-server client-class <v> option time-server` (2 places)
- `service dhcp-server client-class <v> option time-zone` (2 places)
- `service dhcp-server client-class <v> option vendor-option ubiquiti unifi-controller` (2 places)
- `service dhcp-server client-class <v> option wins-server` (2 places)
- `service dhcp-server client-class <v> option wpad-url` (2 places)
- `service dhcp-server client-class <v> vendor-class-id substring value` (2 places)
- `service dhcp-server client-class <v> vendor-class-id value` (2 places)
- `service dhcp-server log-level` (2 places)
- `service dhcpv6-server log-level` (2 places)
- `service dhcpv6-server shared-network-name <v> option time-zone` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> option time-zone` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option time-zone` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option time-zone` (2 places)
- `service dns forwarding minimum-ttl-override`
- `service dns forwarding nothing-below-nxdomain`
- `service dns forwarding options security-status-poll-domain`
- `service dns forwarding recursion-exclude-address`
- `service dns forwarding ttl-percent`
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
- `service https api rest authentication expiration`
- `service https api rest authentication oidc audience`
- `service https api rest authentication oidc issuer`
- `service https api rest authentication oidc jwks-url`
- `service https api rest authentication secret-length`
- `service https certificates verify-client`
- `service ipoe-server authentication radius message-authenticator include-access-request`
- `service ipoe-server authentication radius message-authenticator require-access-response`
- `service ipoe-server idle-timeout`
- `service ipoe-server lease-time`
- `service ipoe-server max-lease-time`
- `service ipoe-server rebind-time`
- `service ipoe-server renew-time`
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
- `service monitoring telegraf prometheus input <v>`
- `service monitoring telegraf prometheus input <v> insecure`
- `service monitoring telegraf prometheus input <v> password`
- `service monitoring telegraf prometheus input <v> url`
- `service monitoring telegraf prometheus input <v> username`
- `service monitoring zabbix-agent vrf`
- `service ntp local-stratum`
- `service ntp ptp port`
- `service ntp server <v> extfield-f323`
- `service ntp server <v> interleave`
- `service ntp server <v> maxpoll`
- `service ntp server <v> minpoll`
- `service ntp server <v> presend`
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
- `service router-advert interface <v> prefix <v> base-interface`
- `service ssh ciphers`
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

**Container**

- `container name <v> allow-host-cgroups`
- `container name <v> stop-timeout`
- `container name <v> tmpfs <v> chown`

**System**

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
- `system config-management commit-archive vrf`
- `system console device <v> kernel`
- `system frr watchfrr-timeout`
- `system login operator-group <v>`
- `system login operator-group <v> command-policy allow`
- `system login user <v> operator group`
- `system option fips`
- `system option kdump dump-path`
- `system option kdump memory`
- `system watchdog module`
- `system watchdog reboot-timeout`
- `system watchdog shutdown-timeout`
- `system watchdog timeout`

**VPP**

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
- `vpp settings resource-allocation memory stats per-node-counters`
- `vpp settings resource-allocation memory stats size`

</details>

<details>

<summary>2025.11: 558 hidden (725 places)</summary>

**Interfaces**

- `interfaces bridge <v> member interface <v> disable-learning`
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
- `interfaces ethernet <v> offload rx`
- `interfaces ethernet <v> switchdev`
- `interfaces openvpn <v> encryption data-ciphers-fallback`
- `interfaces openvpn <v> ip-version`
- `interfaces openvpn <v> mtu`
- `interfaces pseudo-ethernet <v> anycast-gateway`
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
- `interfaces vxlan <v> gbp`
- `interfaces wireless <v> security wpa password`

**Protocols**

- `protocols bgp address-family ipv6-unicast redistribute table <v>` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute table <v> metric` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute table <v> route-map` (2 places)
- `protocols bgp address-family ipv6-unicast route-map vrf import` (2 places)
- `protocols bgp bmp target <v> monitor ipv4-unicast local-rib` (2 places)
- `protocols bgp bmp target <v> monitor ipv6-unicast local-rib` (2 places)
- `protocols bgp bmp target <v> source-interface` (2 places)
- `protocols bgp interface <v> mpls l3vpn-multi-domain-switching` (2 places)
- `protocols bgp neighbor <v> address-family link-state` (2 places)
- `protocols bgp neighbor <v> bfd strict hold-time` (2 places)
- `protocols bgp parameters as-notation` (2 places)
- `protocols bgp parameters input-queue-limit`
- `protocols bgp parameters output-queue-limit`
- `protocols bgp parameters update-delay establish-wait` (2 places)
- `protocols bgp parameters update-delay max-delay` (2 places)
- `protocols bgp peer-group <v> address-family link-state` (2 places)
- `protocols bgp peer-group <v> bfd strict hold-time` (2 places)
- `protocols isis distribute link-state` (2 places)
- `protocols isis segment-routing srv6 interface` (2 places)
- `protocols isis segment-routing srv6 node-msd max-end-d` (2 places)
- `protocols isis segment-routing srv6 node-msd max-end-pop` (2 places)
- `protocols isis segment-routing srv6 node-msd max-h-encaps` (2 places)
- `protocols isis segment-routing srv6 node-msd max-segs-left` (2 places)
- `protocols isis traffic-engineering export` (2 places)
- `protocols ospf area <v> virtual-link <v> authentication null` (2 places)
- `protocols ospf compatible rfc1583` (2 places)
- `protocols ospf compatible rfc7474` (2 places)
- `protocols ospf interface <v> authentication null` (2 places)
- `protocols segment-routing srv6 encapsulation source-address`
- `protocols segment-routing srv6 locator <v> format`
- `protocols segment-routing traffic-engineering database-import-protocol isis`
- `protocols segment-routing traffic-engineering database-import-protocol ospf`
- `protocols segment-routing traffic-engineering segment-list <v>`
- `protocols segment-routing traffic-engineering segment-list <v> index <v>`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> mpls label`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai adjacency ipv4 destination-identifier`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai adjacency ipv4 source-identifier`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai adjacency ipv6 destination-identifier`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai adjacency ipv6 source-identifier`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv4 prefix-identifier <v>`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv4 prefix-identifier <v> algorithm spf`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv4 prefix-identifier <v> algorithm strict-spf`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv6 prefix-identifier <v>`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv6 prefix-identifier <v> algorithm spf`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv6 prefix-identifier <v> algorithm strict-spf`
- `protocols static route <v> blackhole disable` (2 places)
- `protocols static route <v> interface <v> segments` (2 places)
- `protocols static route <v> next-hop <v> segments` (2 places)
- `protocols static route <v> reject disable` (2 places)
- `protocols static route6 <v> blackhole disable` (2 places)
- `protocols static route6 <v> reject disable` (2 places)
- `protocols static table <v> route <v> blackhole disable`
- `protocols static table <v> route <v> interface <v> segments`
- `protocols static table <v> route <v> next-hop <v> segments`
- `protocols static table <v> route <v> reject disable`
- `protocols static table <v> route6 <v> blackhole disable`
- `protocols static table <v> route6 <v> reject disable`
- `protocols traffic-engineering admin-group <v>`
- `protocols traffic-engineering admin-group <v> bit-position`
- `protocols traffic-engineering interface <v>`
- `protocols traffic-engineering interface <v> admin-group`
- `protocols traffic-engineering interface <v> max-bandwidth`
- `protocols traffic-engineering interface <v> max-reservable-bandwidth`
- `protocols traffic-engineering interface <v> metric`

**Load Balancing**

- `load-balancing haproxy backend <v> http-server-close`
- `load-balancing haproxy backend <v> ssl checks-only`
- `load-balancing haproxy backend <v> timeout tunnel`
- `load-balancing haproxy timeout tunnel`
- `load-balancing wan only-default-route`

**QoS**

- `qos policy cake <v> ack-filter aggressive`
- `qos policy cake <v> flow-isolation`
- `qos policy cake <v> flow-isolation-nat`
- `qos policy cake <v> no-split-gso`

**High Availability**

- `high-availability vrrp group <v> health-check timeout`
- `high-availability vrrp snmp trap`
- `high-availability vrrp sync-group <v> health-check timeout`
- `service conntrack-sync purge-timeout`

**Firewall**

- `firewall <v> disable-conntrack` (6 places)
- `firewall <v> rule <v> destination geoip asn` (12 places)
- `firewall <v> rule <v> destination mac-address-mask` (15 places)
- `firewall <v> rule <v> fib lookup` (12 places)
- `firewall <v> rule <v> fib match route-type` (12 places)
- `firewall <v> rule <v> last-used` (17 places)
- `firewall <v> rule <v> source geoip asn` (12 places)
- `firewall <v> rule <v> source mac-address-mask` (15 places)
- `firewall global-options geoip maxmind-account-id`
- `firewall global-options geoip maxmind-license-key`
- `firewall global-options geoip maxmind-lite`
- `firewall global-options geoip provider`
- `firewall global-options geoip source-address`
- `firewall global-options geoip vrf`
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
- `firewall zone <v> default-firewall ipv6-name`
- `firewall zone <v> default-firewall name`

**NAT**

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

**VPN**

- `vpn ipsec authentication ppk <v>`
- `vpn ipsec authentication ppk <v> id`
- `vpn ipsec authentication ppk <v> secret`
- `vpn ipsec authentication ppk <v> secret-type`
- `vpn ipsec esp-group <v> proposal <v> esn`
- `vpn ipsec ike-group <v> proposal <v> esn`
- `vpn ipsec options dos-protection block-threshold`
- `vpn ipsec options dos-protection cookie-threshold`
- `vpn ipsec options dos-protection cookie-threshold-per-peer`
- `vpn ipsec options dos-protection half-open-timeout`
- `vpn ipsec options dos-protection init-limit-half-open`
- `vpn ipsec options dos-protection init-limit-job-load`
- `vpn ipsec options threads`
- `vpn ipsec remote-access connection <v> authentication always-send-cert`
- `vpn ipsec remote-access connection <v> authentication ppk id`
- `vpn ipsec remote-access connection <v> authentication ppk required`
- `vpn ipsec remote-access connection <v> childless`
- `vpn ipsec site-to-site peer <v> authentication ppk id`
- `vpn ipsec site-to-site peer <v> authentication ppk required`
- `vpn ipsec site-to-site peer <v> childless`
- `vpn ipsec site-to-site peer <v> unique`
- `vpn l2tp remote-access authentication radius message-authenticator include-access-request`
- `vpn l2tp remote-access authentication radius message-authenticator require-access-response`
- `vpn l2tp remote-access ppp-options ipv6-peer-interface-id-secret`
- `vpn openconnect authentication mode certificate user-identifier-field`
- `vpn openconnect script connect`
- `vpn openconnect script disconnect`
- `vpn pptp remote-access authentication radius message-authenticator include-access-request`
- `vpn pptp remote-access authentication radius message-authenticator require-access-response`
- `vpn pptp remote-access ppp-options ipv6-peer-interface-id-secret`
- `vpn sstp authentication radius message-authenticator include-access-request`
- `vpn sstp authentication radius message-authenticator require-access-response`
- `vpn sstp ppp-options ipv6-peer-interface-id-secret`

**Policy**

- `policy route <v> rule <v> destination geoip asn`
- `policy route <v> rule <v> source geoip asn`
- `policy route-map <v> rule <v> match source-peer`
- `policy route6 <v> rule <v> destination geoip asn`
- `policy route6 <v> rule <v> source geoip asn`

**Service**

- `service config-sync exclude-path`
- `service dhcp-server client-class <v>` (2 places)
- `service dhcp-server client-class <v> disable` (2 places)
- `service dhcp-server client-class <v> hostname substring value` (2 places)
- `service dhcp-server client-class <v> hostname value` (2 places)
- `service dhcp-server client-class <v> option bootfile-name` (2 places)
- `service dhcp-server client-class <v> option bootfile-server` (2 places)
- `service dhcp-server client-class <v> option bootfile-size` (2 places)
- `service dhcp-server client-class <v> option captive-portal` (2 places)
- `service dhcp-server client-class <v> option capwap-controller` (2 places)
- `service dhcp-server client-class <v> option client-prefix-length` (2 places)
- `service dhcp-server client-class <v> option default-router` (2 places)
- `service dhcp-server client-class <v> option domain-name` (2 places)
- `service dhcp-server client-class <v> option domain-search` (2 places)
- `service dhcp-server client-class <v> option interface-mtu` (2 places)
- `service dhcp-server client-class <v> option ip-forwarding` (2 places)
- `service dhcp-server client-class <v> option ipv6-only-preferred` (2 places)
- `service dhcp-server client-class <v> option name-server` (2 places)
- `service dhcp-server client-class <v> option ntp-server` (2 places)
- `service dhcp-server client-class <v> option pop-server` (2 places)
- `service dhcp-server client-class <v> option server-identifier` (2 places)
- `service dhcp-server client-class <v> option smtp-server` (2 places)
- `service dhcp-server client-class <v> option static-route <v>` (2 places)
- `service dhcp-server client-class <v> option static-route <v> next-hop` (2 places)
- `service dhcp-server client-class <v> option tftp-server-name` (2 places)
- `service dhcp-server client-class <v> option time-offset` (2 places)
- `service dhcp-server client-class <v> option time-server` (2 places)
- `service dhcp-server client-class <v> option time-zone` (2 places)
- `service dhcp-server client-class <v> option vendor-option ubiquiti unifi-controller` (2 places)
- `service dhcp-server client-class <v> option wins-server` (2 places)
- `service dhcp-server client-class <v> option wpad-url` (2 places)
- `service dhcp-server client-class <v> relay-agent-information circuit-id` (2 places)
- `service dhcp-server client-class <v> relay-agent-information remote-id` (2 places)
- `service dhcp-server client-class <v> vendor-class-id substring value` (2 places)
- `service dhcp-server client-class <v> vendor-class-id value` (2 places)
- `service dhcp-server log-level` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> client-class` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> range <v> client-class` (2 places)
- `service dhcpv6-server log-level` (2 places)
- `service dhcpv6-server shared-network-name <v> option time-zone` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> option time-zone` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option time-zone` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option time-zone` (2 places)
- `service dns forwarding minimum-ttl-override`
- `service dns forwarding nothing-below-nxdomain`
- `service dns forwarding options security-status-poll-domain`
- `service dns forwarding recursion-exclude-address`
- `service dns forwarding ttl-percent`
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
- `service https api rest authentication expiration`
- `service https api rest authentication oidc audience`
- `service https api rest authentication oidc issuer`
- `service https api rest authentication oidc jwks-url`
- `service https api rest authentication secret-length`
- `service https certificates verify-client`
- `service ipoe-server authentication radius message-authenticator include-access-request`
- `service ipoe-server authentication radius message-authenticator require-access-response`
- `service ipoe-server idle-timeout`
- `service ipoe-server lease-time`
- `service ipoe-server max-lease-time`
- `service ipoe-server rebind-time`
- `service ipoe-server renew-time`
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
- `service monitoring telegraf prometheus input <v>`
- `service monitoring telegraf prometheus input <v> insecure`
- `service monitoring telegraf prometheus input <v> password`
- `service monitoring telegraf prometheus input <v> url`
- `service monitoring telegraf prometheus input <v> username`
- `service monitoring zabbix-agent vrf`
- `service ntp local-stratum`
- `service ntp ptp port`
- `service ntp server <v> extfield-f323`
- `service ntp server <v> interleave`
- `service ntp server <v> maxpoll`
- `service ntp server <v> minpoll`
- `service ntp server <v> presend`
- `service ntp server <v> ptp`
- `service ntp source-address`
- `service ntp source-interface`
- `service ntp timestamp interface <v>`
- `service ntp timestamp interface <v> receive-filter`
- `service pppoe-server authentication any-login`
- `service pppoe-server authentication radius message-authenticator include-access-request`
- `service pppoe-server authentication radius message-authenticator require-access-response`
- `service pppoe-server ppp-options ipv6-peer-interface-id-secret`
- `service router-advert interface <v> captive-portal`
- `service router-advert interface <v> no-flush-dnssl`
- `service router-advert interface <v> no-flush-name-server`
- `service router-advert interface <v> no-remove-on-exit`
- `service router-advert interface <v> prefix <v> base-interface`
- `service ssh cipher`
- `service ssh fido pin-required`
- `service ssh fido touch-required`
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

**Container**

- `container name <v> allow-host-cgroups`
- `container name <v> health-check command`
- `container name <v> health-check interval`
- `container name <v> health-check retry`
- `container name <v> health-check timeout`
- `container name <v> stop-timeout`
- `container name <v> tmpfs <v> chown`

**System**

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
- `system config-management commit-archive vrf`
- `system console device <v> kernel`
- `system frr watchfrr-timeout`
- `system login operator-group <v>`
- `system login operator-group <v> command-policy allow`
- `system login user <v> operator group`
- `system option fips`
- `system option kdump dump-path`
- `system option kdump memory`
- `system syslog remote <v> tls auth-mode`
- `system syslog remote <v> tls ca-certificate`
- `system syslog remote <v> tls certificate`
- `system syslog remote <v> tls permitted-peer`
- `system watchdog module`
- `system watchdog reboot-timeout`
- `system watchdog shutdown-timeout`
- `system watchdog timeout`

**VPP**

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
- `vpp settings resource-allocation memory stats per-node-counters`
- `vpp settings resource-allocation memory stats size`

</details>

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

- `protocols bgp address-family ipv6-unicast redistribute table <v>` (2 places): covered
- `protocols bgp address-family ipv6-unicast redistribute table <v> metric` (2 places): covered
- `protocols bgp address-family ipv6-unicast redistribute table <v> route-map` (2 places): covered
- `protocols bgp bmp target <v> source-interface` (2 places): covered
- `protocols bgp neighbor <v> address-family link-state` (2 places): covered
- `protocols bgp peer-group <v> address-family link-state` (2 places): covered
- `protocols segment-routing traffic-engineering database-import-protocol isis`: covered
- `protocols segment-routing traffic-engineering database-import-protocol ospf`: covered
- `protocols segment-routing traffic-engineering segment-list <v>`: covered
- `protocols segment-routing traffic-engineering segment-list <v> index <v>`: covered
- `protocols segment-routing traffic-engineering segment-list <v> index <v> mpls label`: covered
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai adjacency ipv4 destination-identifier`: covered
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai adjacency ipv4 source-identifier`: covered
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai adjacency ipv6 destination-identifier`: covered
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai adjacency ipv6 source-identifier`: covered
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv4 prefix-identifier <v>`: covered
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv4 prefix-identifier <v> algorithm spf`: covered
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv4 prefix-identifier <v> algorithm strict-spf`: covered
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv6 prefix-identifier <v>`: covered
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv6 prefix-identifier <v> algorithm spf`: covered
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv6 prefix-identifier <v> algorithm strict-spf`: covered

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

- `protocols bgp address-family ipv6-unicast route-map vrf import` (2 places): covered
- `protocols bgp interface <v> mpls l3vpn-multi-domain-switching` (2 places): covered
- `protocols bgp neighbor <v> bfd strict hold-time` (2 places): covered
- `protocols bgp parameters as-notation` (2 places): covered
- `protocols bgp parameters input-queue-limit`: covered
- `protocols bgp parameters output-queue-limit`: covered
- `protocols bgp parameters update-delay establish-wait` (2 places): covered
- `protocols bgp parameters update-delay max-delay` (2 places): covered
- `protocols bgp peer-group <v> bfd strict hold-time` (2 places): covered
- `protocols isis distribute link-state` (2 places): covered
- `protocols ospf compatible rfc1583` (2 places): covered
- `protocols ospf compatible rfc7474` (2 places): covered
- `protocols static route <v> blackhole disable` (2 places): covered
- `protocols static route <v> reject disable` (2 places): covered
- `protocols static route6 <v> blackhole disable` (2 places): covered
- `protocols static route6 <v> reject disable` (2 places): covered
- `protocols static table <v> route <v> blackhole disable`: covered
- `protocols static table <v> route <v> reject disable`: covered
- `protocols static table <v> route6 <v> blackhole disable`: covered
- `protocols static table <v> route6 <v> reject disable`: covered

Removed:

- `protocols ospf parameters opaque-lsa` (2 places): not covered
- `protocols ospf parameters rfc1583-compatibility` (2 places): covered

Changed defaults:

| Option | Before | After | App |
| --- | --- | --- | --- |
| `protocols bgp parameters default local-pref` (2 places) | none | `100` | covered |
| `protocols static mroute <v> interface <v> distance` | none | `1` | covered |
| `protocols static mroute <v> next-hop <v> distance` | none | `1` | covered |
| `protocols static route <v> blackhole distance` (2 places) | none | `1` | covered |
| `protocols static route <v> interface <v> distance` (2 places) | none | `1` | covered |
| `protocols static route <v> next-hop <v> distance` (2 places) | none | `1` | covered |
| `protocols static route <v> reject distance` (2 places) | none | `1` | covered |
| `protocols static route6 <v> blackhole distance` (2 places) | none | `1` | covered |
| `protocols static route6 <v> interface <v> distance` (2 places) | none | `1` | covered |
| `protocols static route6 <v> next-hop <v> distance` (2 places) | none | `1` | covered |
| `protocols static route6 <v> reject distance` (2 places) | none | `1` | covered |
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

- `qos policy cake <v> flow-isolation blind`: covered
- `qos policy cake <v> flow-isolation dst-host`: covered
- `qos policy cake <v> flow-isolation dual-dst-host`: covered
- `qos policy cake <v> flow-isolation dual-src-host`: covered
- `qos policy cake <v> flow-isolation flow`: covered
- `qos policy cake <v> flow-isolation host`: covered
- `qos policy cake <v> flow-isolation nat`: covered
- `qos policy cake <v> flow-isolation src-host`: covered
- `qos policy cake <v> flow-isolation triple-isolate`: covered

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
- `policy route-map <v> rule <v> match source-peer`: covered
- `policy route6 <v> rule <v> destination geoip asn`: covered
- `policy route6 <v> rule <v> source geoip asn`: covered

**Service**

New:

- `service dhcp-server client-class <v> hostname substring value` (2 places): covered
- `service dhcp-server client-class <v> hostname value` (2 places): covered
- `service dhcp-server client-class <v> option bootfile-name` (2 places): covered
- `service dhcp-server client-class <v> option bootfile-server` (2 places): covered
- `service dhcp-server client-class <v> option bootfile-size` (2 places): covered
- `service dhcp-server client-class <v> option captive-portal` (2 places): covered
- `service dhcp-server client-class <v> option capwap-controller` (2 places): covered
- `service dhcp-server client-class <v> option client-prefix-length` (2 places): covered
- `service dhcp-server client-class <v> option default-router` (2 places): covered
- `service dhcp-server client-class <v> option domain-name` (2 places): covered
- `service dhcp-server client-class <v> option domain-search` (2 places): covered
- `service dhcp-server client-class <v> option interface-mtu` (2 places): covered
- `service dhcp-server client-class <v> option ip-forwarding` (2 places): covered
- `service dhcp-server client-class <v> option ipv6-only-preferred` (2 places): covered
- `service dhcp-server client-class <v> option name-server` (2 places): covered
- `service dhcp-server client-class <v> option ntp-server` (2 places): covered
- `service dhcp-server client-class <v> option pop-server` (2 places): covered
- `service dhcp-server client-class <v> option server-identifier` (2 places): covered
- `service dhcp-server client-class <v> option smtp-server` (2 places): covered
- `service dhcp-server client-class <v> option static-route <v>` (2 places): covered
- `service dhcp-server client-class <v> option static-route <v> next-hop` (2 places): covered
- `service dhcp-server client-class <v> option tftp-server-name` (2 places): covered
- `service dhcp-server client-class <v> option time-offset` (2 places): covered
- `service dhcp-server client-class <v> option time-server` (2 places): covered
- `service dhcp-server client-class <v> option time-zone` (2 places): covered
- `service dhcp-server client-class <v> option vendor-option ubiquiti unifi-controller` (2 places): covered
- `service dhcp-server client-class <v> option wins-server` (2 places): covered
- `service dhcp-server client-class <v> option wpad-url` (2 places): covered
- `service dhcp-server client-class <v> vendor-class-id substring value` (2 places): covered
- `service dhcp-server client-class <v> vendor-class-id value` (2 places): covered
- `service dhcp-server log-level` (2 places): covered
- `service dhcpv6-server log-level` (2 places): covered
- `service dhcpv6-server shared-network-name <v> option time-zone` (2 places): covered
- `service dhcpv6-server shared-network-name <v> subnet <v> option time-zone` (2 places): covered
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option time-zone` (2 places): covered
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option time-zone` (2 places): covered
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

- `protocols isis segment-routing srv6 interface` (2 places): covered
- `protocols isis segment-routing srv6 node-msd max-end-d` (2 places): covered
- `protocols isis segment-routing srv6 node-msd max-end-pop` (2 places): covered
- `protocols isis segment-routing srv6 node-msd max-h-encaps` (2 places): covered
- `protocols isis segment-routing srv6 node-msd max-segs-left` (2 places): covered
- `protocols ospf area <v> virtual-link <v> authentication null` (2 places): covered
- `protocols ospf interface <v> authentication null` (2 places): covered
- `protocols segment-routing srv6 encapsulation source-address`: covered
- `protocols static route <v> interface <v> segments` (2 places): covered
- `protocols static route <v> next-hop <v> segments` (2 places): covered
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

- `protocols bgp bmp target <v> monitor ipv4-unicast local-rib` (2 places): covered
- `protocols bgp bmp target <v> monitor ipv6-unicast local-rib` (2 places): covered
- `protocols isis traffic-engineering export` (2 places): covered
- `protocols segment-routing srv6 locator <v> format`: covered
- `protocols traffic-engineering admin-group <v>`: covered
- `protocols traffic-engineering admin-group <v> bit-position`: covered
- `protocols traffic-engineering interface <v>`: covered
- `protocols traffic-engineering interface <v> admin-group`: covered
- `protocols traffic-engineering interface <v> max-bandwidth`: covered
- `protocols traffic-engineering interface <v> max-reservable-bandwidth`: covered
- `protocols traffic-engineering interface <v> metric`: covered

Changed defaults:

| Option | Before | After | App |
| --- | --- | --- | --- |
| `protocols isis lsp-gen-interval` (2 places) | none | `30` | covered |
| `protocols isis lsp-refresh-interval` (2 places) | none | `900` | covered |
| `protocols isis max-lsp-lifetime` (2 places) | none | `1200` | covered |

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

- `service dhcp-server client-class <v>` (2 places): covered
- `service dhcp-server client-class <v> disable` (2 places): covered
- `service dhcp-server client-class <v> relay-agent-information circuit-id` (2 places): covered
- `service dhcp-server client-class <v> relay-agent-information remote-id` (2 places): covered
- `service dhcp-server shared-network-name <v> subnet <v> client-class` (2 places): covered
- `service dhcp-server shared-network-name <v> subnet <v> range <v> client-class` (2 places): covered
- `service router-advert interface <v> captive-portal`: covered
- `service ssh cipher`: covered
- `service ssh fido pin-required`: covered
- `service ssh fido touch-required`: covered

Removed:

- `service pppoe-server interface <v> vpp-cp`: not covered
- `service ssh ciphers`: covered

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

<summary>Protocols: 1413 never tested (2346 places)</summary>

- `protocols babel distribute-list ipv4 access-list in`
- `protocols babel distribute-list ipv4 access-list out`
- `protocols babel distribute-list ipv4 interface <v>`
- `protocols babel distribute-list ipv4 interface <v> access-list in`
- `protocols babel distribute-list ipv4 interface <v> access-list out`
- `protocols babel distribute-list ipv4 interface <v> prefix-list in`
- `protocols babel distribute-list ipv4 interface <v> prefix-list out`
- `protocols babel distribute-list ipv4 prefix-list out`
- `protocols babel distribute-list ipv6 access-list in`
- `protocols babel distribute-list ipv6 access-list out`
- `protocols babel distribute-list ipv6 interface <v>`
- `protocols babel distribute-list ipv6 interface <v> access-list in`
- `protocols babel distribute-list ipv6 interface <v> access-list out`
- `protocols babel distribute-list ipv6 interface <v> prefix-list in`
- `protocols babel distribute-list ipv6 interface <v> prefix-list out`
- `protocols babel distribute-list ipv6 prefix-list in`
- `protocols babel distribute-list ipv6 prefix-list out`
- `protocols babel interface <v> max-rtt-penalty`
- `protocols babel interface <v> rtt-decay`
- `protocols babel interface <v> rtt-max`
- `protocols babel interface <v> rtt-min`
- `protocols babel interface <v> split-horizon`
- `protocols babel interface <v> update-interval`
- `protocols babel parameters diversity`
- `protocols babel parameters diversity-factor`
- `protocols babel parameters resend-delay`
- `protocols babel parameters smoothing-half-life`
- `protocols babel redistribute ipv4 bgp`
- `protocols babel redistribute ipv4 isis`
- `protocols babel redistribute ipv4 kernel`
- `protocols babel redistribute ipv4 nhrp`
- `protocols babel redistribute ipv4 openfabric`
- `protocols babel redistribute ipv4 ospf`
- `protocols babel redistribute ipv4 rip`
- `protocols babel redistribute ipv4 static`
- `protocols babel redistribute ipv6 bgp`
- `protocols babel redistribute ipv6 connected`
- `protocols babel redistribute ipv6 isis`
- `protocols babel redistribute ipv6 kernel`
- `protocols babel redistribute ipv6 nhrp`
- `protocols babel redistribute ipv6 openfabric`
- `protocols babel redistribute ipv6 ospfv3`
- `protocols babel redistribute ipv6 ripng`
- `protocols babel redistribute ipv6 static`
- `protocols bfd peer <v> interval receive`
- `protocols bfd peer <v> interval transmit`
- `protocols bfd profile <v> echo-mode`
- `protocols bfd profile <v> interval echo-interval`
- `protocols bfd profile <v> minimum-ttl`
- `protocols bfd profile <v> passive`
- `protocols bfd profile <v> shutdown`
- `protocols bgp address-family ipv4-labeled-unicast aggregate-address <v>` (2 places)
- `protocols bgp address-family ipv4-labeled-unicast aggregate-address <v> as-set` (2 places)
- `protocols bgp address-family ipv4-labeled-unicast aggregate-address <v> route-map` (2 places)
- `protocols bgp address-family ipv4-labeled-unicast aggregate-address <v> summary-only` (2 places)
- `protocols bgp address-family ipv4-labeled-unicast maximum-paths ibgp` (2 places)
- `protocols bgp address-family ipv4-labeled-unicast network <v> backdoor` (2 places)
- `protocols bgp address-family ipv4-labeled-unicast network <v> route-map` (2 places)
- `protocols bgp address-family ipv4-multicast aggregate-address <v> as-set` (2 places)
- `protocols bgp address-family ipv4-multicast aggregate-address <v> route-map` (2 places)
- `protocols bgp address-family ipv4-multicast aggregate-address <v> summary-only` (2 places)
- `protocols bgp address-family ipv4-multicast distance prefix <v>` (2 places)
- `protocols bgp address-family ipv4-multicast distance prefix <v> distance` (2 places)
- `protocols bgp address-family ipv4-multicast network <v>` (2 places)
- `protocols bgp address-family ipv4-multicast network <v> backdoor` (2 places)
- `protocols bgp address-family ipv4-multicast network <v> route-map` (2 places)
- `protocols bgp address-family ipv4-unicast aggregate-address <v> as-set` (2 places)
- `protocols bgp address-family ipv4-unicast aggregate-address <v> route-map` (2 places)
- `protocols bgp address-family ipv4-unicast distance prefix <v>` (2 places)
- `protocols bgp address-family ipv4-unicast distance prefix <v> distance` (2 places)
- `protocols bgp address-family ipv4-unicast export vpn`
- `protocols bgp address-family ipv4-unicast import vpn`
- `protocols bgp address-family ipv4-unicast label vpn allocation-mode per-nexthop` (2 places)
- `protocols bgp address-family ipv4-unicast label vpn export`
- `protocols bgp address-family ipv4-unicast maximum-paths ibgp` (2 places)
- `protocols bgp address-family ipv4-unicast network <v> backdoor` (2 places)
- `protocols bgp address-family ipv4-unicast network <v> route-map` (2 places)
- `protocols bgp address-family ipv4-unicast nexthop vpn export` (2 places)
- `protocols bgp address-family ipv4-unicast rd vpn export`
- `protocols bgp address-family ipv4-unicast redistribute babel metric` (2 places)
- `protocols bgp address-family ipv4-unicast redistribute babel route-map` (2 places)
- `protocols bgp address-family ipv4-unicast redistribute isis metric` (2 places)
- `protocols bgp address-family ipv4-unicast redistribute isis route-map` (2 places)
- `protocols bgp address-family ipv4-unicast redistribute kernel metric` (2 places)
- `protocols bgp address-family ipv4-unicast redistribute kernel route-map` (2 places)
- `protocols bgp address-family ipv4-unicast redistribute nhrp metric` (2 places)
- `protocols bgp address-family ipv4-unicast redistribute nhrp route-map` (2 places)
- `protocols bgp address-family ipv4-unicast redistribute ospf metric` (2 places)
- `protocols bgp address-family ipv4-unicast redistribute ospf route-map` (2 places)
- `protocols bgp address-family ipv4-unicast redistribute rip metric` (2 places)
- `protocols bgp address-family ipv4-unicast redistribute rip route-map` (2 places)
- `protocols bgp address-family ipv4-unicast redistribute static metric` (2 places)
- `protocols bgp address-family ipv4-unicast redistribute static route-map` (2 places)
- `protocols bgp address-family ipv4-unicast redistribute table <v> metric` (2 places)
- `protocols bgp address-family ipv4-unicast redistribute table <v> route-map` (2 places)
- `protocols bgp address-family ipv4-unicast route-map vpn export` (2 places)
- `protocols bgp address-family ipv4-unicast route-map vpn import` (2 places)
- `protocols bgp address-family ipv4-unicast route-map vrf import` (2 places)
- `protocols bgp address-family ipv4-unicast route-target vpn both`
- `protocols bgp address-family ipv4-unicast route-target vpn export` (2 places)
- `protocols bgp address-family ipv4-unicast route-target vpn import` (2 places)
- `protocols bgp address-family ipv4-unicast sid vpn export` (2 places)
- `protocols bgp address-family ipv6-flowspec local-install interface` (2 places)
- `protocols bgp address-family ipv6-labeled-unicast aggregate-address <v> as-set` (2 places)
- `protocols bgp address-family ipv6-labeled-unicast aggregate-address <v> route-map` (2 places)
- `protocols bgp address-family ipv6-labeled-unicast aggregate-address <v> summary-only` (2 places)
- `protocols bgp address-family ipv6-labeled-unicast network <v>` (2 places)
- `protocols bgp address-family ipv6-labeled-unicast network <v> route-map` (2 places)
- `protocols bgp address-family ipv6-multicast distance external` (2 places)
- `protocols bgp address-family ipv6-multicast distance internal` (2 places)
- `protocols bgp address-family ipv6-multicast distance local` (2 places)
- `protocols bgp address-family ipv6-multicast distance prefix <v>` (2 places)
- `protocols bgp address-family ipv6-multicast distance prefix <v> distance` (2 places)
- `protocols bgp address-family ipv6-multicast network <v> path-limit` (2 places)
- `protocols bgp address-family ipv6-multicast network <v> route-map` (2 places)
- `protocols bgp address-family ipv6-unicast aggregate-address <v>` (2 places)
- `protocols bgp address-family ipv6-unicast aggregate-address <v> as-set` (2 places)
- `protocols bgp address-family ipv6-unicast aggregate-address <v> route-map` (2 places)
- `protocols bgp address-family ipv6-unicast aggregate-address <v> summary-only` (2 places)
- `protocols bgp address-family ipv6-unicast distance external` (2 places)
- `protocols bgp address-family ipv6-unicast distance internal` (2 places)
- `protocols bgp address-family ipv6-unicast distance local` (2 places)
- `protocols bgp address-family ipv6-unicast distance prefix <v>` (2 places)
- `protocols bgp address-family ipv6-unicast distance prefix <v> distance` (2 places)
- `protocols bgp address-family ipv6-unicast export vpn` (2 places)
- `protocols bgp address-family ipv6-unicast import vpn` (2 places)
- `protocols bgp address-family ipv6-unicast import vrf` (2 places)
- `protocols bgp address-family ipv6-unicast label vpn allocation-mode per-nexthop` (2 places)
- `protocols bgp address-family ipv6-unicast label vpn export` (2 places)
- `protocols bgp address-family ipv6-unicast maximum-paths ebgp` (2 places)
- `protocols bgp address-family ipv6-unicast maximum-paths ibgp` (2 places)
- `protocols bgp address-family ipv6-unicast network <v> path-limit` (2 places)
- `protocols bgp address-family ipv6-unicast network <v> route-map` (2 places)
- `protocols bgp address-family ipv6-unicast nexthop vpn export` (2 places)
- `protocols bgp address-family ipv6-unicast rd vpn export` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute babel metric` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute babel route-map` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute connected metric` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute connected route-map` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute isis metric` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute isis route-map` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute kernel metric` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute kernel route-map` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute nhrp metric` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute nhrp route-map` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute ospfv3 metric` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute ospfv3 route-map` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute ripng metric` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute ripng route-map` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute static metric` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute static route-map` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute table <v>` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute table <v> metric` (2 places)
- `protocols bgp address-family ipv6-unicast redistribute table <v> route-map` (2 places)
- `protocols bgp address-family ipv6-unicast route-map vpn export` (2 places)
- `protocols bgp address-family ipv6-unicast route-map vpn import` (2 places)
- `protocols bgp address-family ipv6-unicast route-map vrf import` (2 places)
- `protocols bgp address-family ipv6-unicast route-target vpn both` (2 places)
- `protocols bgp address-family ipv6-unicast route-target vpn export` (2 places)
- `protocols bgp address-family ipv6-unicast route-target vpn import` (2 places)
- `protocols bgp address-family ipv6-unicast sid vpn export` (2 places)
- `protocols bgp address-family ipv6-vpn network <v>` (2 places)
- `protocols bgp address-family ipv6-vpn network <v> label` (2 places)
- `protocols bgp address-family ipv6-vpn network <v> rd` (2 places)
- `protocols bgp address-family l2vpn-evpn advertise ipv4 unicast route-map` (2 places)
- `protocols bgp address-family l2vpn-evpn advertise ipv6 unicast route-map` (2 places)
- `protocols bgp address-family l2vpn-evpn advertise-pip` (2 places)
- `protocols bgp address-family l2vpn-evpn default-originate ipv4` (2 places)
- `protocols bgp address-family l2vpn-evpn default-originate ipv6` (2 places)
- `protocols bgp address-family l2vpn-evpn flooding head-end-replication` (2 places)
- `protocols bgp address-family l2vpn-evpn route-target export` (2 places)
- `protocols bgp address-family l2vpn-evpn vni <v> advertise-default-gw` (2 places)
- `protocols bgp address-family l2vpn-evpn vni <v> advertise-svi-ip` (2 places)
- `protocols bgp address-family l2vpn-evpn vni <v> rd` (2 places)
- `protocols bgp address-family l2vpn-evpn vni <v> route-target export` (2 places)
- `protocols bgp address-family l2vpn-evpn vni <v> route-target import` (2 places)
- `protocols bgp bmp mirror-buffer-limit` (2 places)
- `protocols bgp bmp target <v>` (2 places)
- `protocols bgp bmp target <v> address` (2 places)
- `protocols bgp bmp target <v> max-retry` (2 places)
- `protocols bgp bmp target <v> min-retry` (2 places)
- `protocols bgp bmp target <v> mirror` (2 places)
- `protocols bgp bmp target <v> monitor ipv4-unicast local-rib` (2 places)
- `protocols bgp bmp target <v> monitor ipv4-unicast post-policy` (2 places)
- `protocols bgp bmp target <v> monitor ipv4-unicast pre-policy` (2 places)
- `protocols bgp bmp target <v> monitor ipv6-unicast local-rib` (2 places)
- `protocols bgp bmp target <v> monitor ipv6-unicast post-policy` (2 places)
- `protocols bgp bmp target <v> monitor ipv6-unicast pre-policy` (2 places)
- `protocols bgp bmp target <v> port` (2 places)
- `protocols bgp bmp target <v> source-interface` (2 places)
- `protocols bgp listen limit` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-flowspec filter-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-flowspec filter-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-flowspec prefix-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-flowspec prefix-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-flowspec route-map export` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-flowspec route-map import` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-flowspec route-server-client` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast addpath-tx-all` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast addpath-tx-per-as` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast allowas-in number` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast as-override` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast attribute-unchanged as-path` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast attribute-unchanged med` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast attribute-unchanged next-hop` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast capability orf prefix-list receive` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast capability orf prefix-list send` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast conditionally-advertise advertise-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast conditionally-advertise exist-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast conditionally-advertise non-exist-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast default-originate route-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast disable-send-community extended` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast disable-send-community standard` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast distribute-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast distribute-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast filter-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast filter-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast maximum-prefix` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast maximum-prefix-out` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast nexthop-self force` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast prefix-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast prefix-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast remove-private-as all` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast route-map export` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast route-map import` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast route-server-client` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-labeled-unicast unsuppress-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast addpath-tx-all` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast addpath-tx-per-as` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast allowas-in number` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast as-override` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast attribute-unchanged as-path` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast attribute-unchanged med` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast attribute-unchanged next-hop` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast capability orf prefix-list receive` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast capability orf prefix-list send` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast conditionally-advertise advertise-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast conditionally-advertise exist-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast conditionally-advertise non-exist-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast default-originate route-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast disable-send-community extended` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast disable-send-community standard` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast distribute-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast distribute-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast filter-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast filter-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast maximum-prefix` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast maximum-prefix-out` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast nexthop-self force` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast prefix-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast prefix-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast remove-private-as all` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast route-map export` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast route-map import` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast route-server-client` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-multicast unsuppress-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast addpath-tx-per-as` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast allowas-in number` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast as-override` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast attribute-unchanged as-path` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast attribute-unchanged med` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast attribute-unchanged next-hop` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast capability orf prefix-list receive` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast capability orf prefix-list send` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast conditionally-advertise advertise-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast conditionally-advertise exist-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast conditionally-advertise non-exist-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast default-originate route-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast disable-send-community standard` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast distribute-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast distribute-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast filter-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast filter-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast maximum-prefix-out` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast nexthop-self force` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast prefix-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast prefix-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast remove-private-as all` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast route-map import` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast route-reflector-client` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast route-server-client` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast soft-reconfiguration inbound` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-unicast unsuppress-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-vpn addpath-tx-all` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-vpn addpath-tx-per-as` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-vpn allowas-in number` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-vpn as-override` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-vpn attribute-unchanged as-path` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-vpn attribute-unchanged med` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-vpn attribute-unchanged next-hop` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-vpn conditionally-advertise advertise-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-vpn conditionally-advertise exist-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-vpn conditionally-advertise non-exist-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-vpn disable-send-community extended` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-vpn disable-send-community standard` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-vpn distribute-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-vpn distribute-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-vpn filter-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-vpn filter-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-vpn maximum-prefix` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-vpn maximum-prefix-out` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-vpn nexthop-self force` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-vpn prefix-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-vpn prefix-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-vpn remove-private-as all` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-vpn route-map export` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-vpn route-map import` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-vpn route-server-client` (2 places)
- `protocols bgp neighbor <v> address-family ipv4-vpn unsuppress-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-flowspec filter-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-flowspec filter-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-flowspec prefix-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-flowspec prefix-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-flowspec route-map export` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-flowspec route-map import` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-flowspec route-server-client` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast addpath-tx-all` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast addpath-tx-per-as` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast allowas-in number` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast as-override` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast attribute-unchanged as-path` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast attribute-unchanged med` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast attribute-unchanged next-hop` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast capability orf prefix-list receive` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast capability orf prefix-list send` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast conditionally-advertise advertise-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast conditionally-advertise exist-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast conditionally-advertise non-exist-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast default-originate route-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast disable-send-community extended` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast disable-send-community standard` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast distribute-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast distribute-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast filter-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast filter-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast maximum-prefix` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast maximum-prefix-out` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast nexthop-local unchanged` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast nexthop-self force` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast prefix-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast prefix-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast remove-private-as all` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast route-map export` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast route-map import` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast route-server-client` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-labeled-unicast unsuppress-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast addpath-tx-all` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast addpath-tx-per-as` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast allowas-in number` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast as-override` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast attribute-unchanged as-path` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast attribute-unchanged med` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast attribute-unchanged next-hop` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast conditionally-advertise advertise-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast conditionally-advertise exist-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast conditionally-advertise non-exist-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast default-originate route-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast disable-send-community extended` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast disable-send-community standard` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast distribute-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast distribute-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast filter-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast filter-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast maximum-prefix` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast maximum-prefix-out` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast nexthop-local unchanged` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast nexthop-self force` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast prefix-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast prefix-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast remove-private-as all` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast route-map export` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast route-map import` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast route-server-client` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-multicast unsuppress-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast addpath-tx-all` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast addpath-tx-per-as` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast as-override` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast attribute-unchanged as-path` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast attribute-unchanged next-hop` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast capability orf prefix-list receive` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast capability orf prefix-list send` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast conditionally-advertise advertise-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast conditionally-advertise exist-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast conditionally-advertise non-exist-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast default-originate route-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast disable-send-community extended` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast disable-send-community standard` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast distribute-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast distribute-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast filter-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast filter-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast maximum-prefix` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast maximum-prefix-out` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast nexthop-self force` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast prefix-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast prefix-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast remove-private-as all` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast route-map export` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast route-map import` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast route-reflector-client` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast route-server-client` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast soft-reconfiguration inbound` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast unsuppress-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-unicast weight` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn addpath-tx-all` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn addpath-tx-per-as` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn allowas-in number` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn as-override` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn attribute-unchanged as-path` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn attribute-unchanged med` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn attribute-unchanged next-hop` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn conditionally-advertise advertise-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn conditionally-advertise exist-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn conditionally-advertise non-exist-map` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn disable-send-community extended` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn disable-send-community standard` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn distribute-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn distribute-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn filter-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn filter-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn maximum-prefix` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn maximum-prefix-out` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn nexthop-local unchanged` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn nexthop-self force` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn prefix-list export` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn prefix-list import` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn remove-private-as all` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn route-map export` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn route-map import` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn route-server-client` (2 places)
- `protocols bgp neighbor <v> address-family ipv6-vpn unsuppress-map` (2 places)
- `protocols bgp neighbor <v> address-family l2vpn-evpn allowas-in number` (2 places)
- `protocols bgp neighbor <v> address-family l2vpn-evpn attribute-unchanged as-path` (2 places)
- `protocols bgp neighbor <v> address-family l2vpn-evpn attribute-unchanged med` (2 places)
- `protocols bgp neighbor <v> address-family l2vpn-evpn attribute-unchanged next-hop` (2 places)
- `protocols bgp neighbor <v> address-family l2vpn-evpn nexthop-self force` (2 places)
- `protocols bgp neighbor <v> address-family l2vpn-evpn route-map export` (2 places)
- `protocols bgp neighbor <v> address-family l2vpn-evpn route-map import` (2 places)
- `protocols bgp neighbor <v> address-family l2vpn-evpn route-server-client` (2 places)
- `protocols bgp neighbor <v> advertisement-interval` (2 places)
- `protocols bgp neighbor <v> bfd check-control-plane-failure` (2 places)
- `protocols bgp neighbor <v> bfd profile` (2 places)
- `protocols bgp neighbor <v> bfd strict hold-time` (2 places)
- `protocols bgp neighbor <v> capability dynamic` (2 places)
- `protocols bgp neighbor <v> capability software-version` (2 places)
- `protocols bgp neighbor <v> disable-capability-negotiation` (2 places)
- `protocols bgp neighbor <v> disable-connected-check` (2 places)
- `protocols bgp neighbor <v> enforce-first-as` (2 places)
- `protocols bgp neighbor <v> interface peer-group` (2 places)
- `protocols bgp neighbor <v> interface source-interface` (2 places)
- `protocols bgp neighbor <v> interface v6only peer-group` (2 places)
- `protocols bgp neighbor <v> interface v6only remote-as` (2 places)
- `protocols bgp neighbor <v> local-role <v> strict` (2 places)
- `protocols bgp neighbor <v> override-capability` (2 places)
- `protocols bgp neighbor <v> passive` (2 places)
- `protocols bgp neighbor <v> path-attribute treat-as-withdraw` (2 places)
- `protocols bgp neighbor <v> solo` (2 places)
- `protocols bgp neighbor <v> strict-capability-match` (2 places)
- `protocols bgp neighbor <v> update-source` (2 places)
- `protocols bgp parameters allow-martian-nexthop` (2 places)
- `protocols bgp parameters always-compare-med` (2 places)
- `protocols bgp parameters bestpath as-path confed` (2 places)
- `protocols bgp parameters bestpath as-path ignore` (2 places)
- `protocols bgp parameters bestpath as-path multipath-relax` (2 places)
- `protocols bgp parameters bestpath bandwidth` (2 places)
- `protocols bgp parameters bestpath compare-routerid` (2 places)
- `protocols bgp parameters conditional-advertisement timer` (2 places)
- `protocols bgp parameters disable-ebgp-connected-route-check` (2 places)
- `protocols bgp parameters distance global external` (2 places)
- `protocols bgp parameters distance global internal` (2 places)
- `protocols bgp parameters distance global local` (2 places)
- `protocols bgp parameters distance prefix <v>` (2 places)
- `protocols bgp parameters distance prefix <v> distance` (2 places)
- `protocols bgp parameters fast-convergence` (2 places)
- `protocols bgp parameters graceful-restart stalepath-time` (2 places)
- `protocols bgp parameters labeled-unicast` (2 places)
- `protocols bgp parameters network-import-check` (2 places)
- `protocols bgp parameters no-client-to-client-reflection` (2 places)
- `protocols bgp parameters no-fast-external-failover` (2 places)
- `protocols bgp parameters no-hard-administrative-reset` (2 places)
- `protocols bgp parameters no-suppress-duplicates` (2 places)
- `protocols bgp parameters output-queue-limit`
- `protocols bgp parameters reject-as-sets` (2 places)
- `protocols bgp parameters route-reflector-allow-outbound-policy` (2 places)
- `protocols bgp parameters shutdown` (2 places)
- `protocols bgp parameters update-delay establish-wait` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast addpath-tx-all` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast addpath-tx-per-as` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast allowas-in number` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast as-override` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast attribute-unchanged as-path` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast attribute-unchanged med` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast attribute-unchanged next-hop` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast capability orf prefix-list receive` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast capability orf prefix-list send` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast conditionally-advertise advertise-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast conditionally-advertise exist-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast conditionally-advertise non-exist-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast default-originate route-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast disable-send-community extended` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast disable-send-community standard` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast distribute-list export` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast distribute-list import` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast filter-list export` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast filter-list import` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast maximum-prefix` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast maximum-prefix-out` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast nexthop-self force` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast prefix-list export` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast prefix-list import` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast remove-private-as all` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast route-map export` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast route-map import` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast route-reflector-client` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast route-server-client` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast soft-reconfiguration inbound` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast unsuppress-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-labeled-unicast weight` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast addpath-tx-all` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast addpath-tx-per-as` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast allowas-in number` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast as-override` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast attribute-unchanged as-path` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast attribute-unchanged med` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast attribute-unchanged next-hop` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast capability orf prefix-list receive` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast capability orf prefix-list send` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast conditionally-advertise advertise-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast conditionally-advertise exist-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast conditionally-advertise non-exist-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast default-originate route-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast disable-send-community extended` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast disable-send-community standard` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast distribute-list export` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast distribute-list import` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast filter-list export` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast filter-list import` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast maximum-prefix` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast maximum-prefix-out` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast nexthop-self force` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast prefix-list export` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast remove-private-as all` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast route-map export` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast route-map import` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast route-reflector-client` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast route-server-client` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast soft-reconfiguration inbound` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast unsuppress-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-unicast weight` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn addpath-tx-all` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn addpath-tx-per-as` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn allowas-in number` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn as-override` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn attribute-unchanged as-path` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn attribute-unchanged med` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn attribute-unchanged next-hop` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn conditionally-advertise advertise-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn conditionally-advertise exist-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn conditionally-advertise non-exist-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn disable-send-community extended` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn disable-send-community standard` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn distribute-list export` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn distribute-list import` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn filter-list export` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn filter-list import` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn maximum-prefix` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn maximum-prefix-out` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn nexthop-self force` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn prefix-list export` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn prefix-list import` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn remove-private-as all` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn route-map export` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn route-map import` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn route-reflector-client` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn route-server-client` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn soft-reconfiguration inbound` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn unsuppress-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv4-vpn weight` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast addpath-tx-all` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast addpath-tx-per-as` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast allowas-in number` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast as-override` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast attribute-unchanged as-path` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast attribute-unchanged med` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast attribute-unchanged next-hop` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast capability orf prefix-list receive` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast capability orf prefix-list send` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast conditionally-advertise advertise-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast conditionally-advertise exist-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast conditionally-advertise non-exist-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast default-originate route-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast disable-send-community extended` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast disable-send-community standard` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast distribute-list export` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast distribute-list import` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast filter-list export` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast filter-list import` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast maximum-prefix` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast maximum-prefix-out` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast nexthop-local unchanged` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast nexthop-self force` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast prefix-list export` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast prefix-list import` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast remove-private-as all` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast route-map export` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast route-map import` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast route-reflector-client` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast route-server-client` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast soft-reconfiguration inbound` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast unsuppress-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-labeled-unicast weight` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast addpath-tx-all` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast addpath-tx-per-as` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast allowas-in number` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast as-override` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast attribute-unchanged as-path` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast attribute-unchanged med` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast attribute-unchanged next-hop` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast capability orf prefix-list receive` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast capability orf prefix-list send` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast conditionally-advertise advertise-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast conditionally-advertise exist-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast conditionally-advertise non-exist-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast default-originate route-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast disable-send-community extended` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast disable-send-community standard` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast distribute-list export` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast distribute-list import` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast filter-list export` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast filter-list import` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast maximum-prefix` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast maximum-prefix-out` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast nexthop-local unchanged` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast nexthop-self force` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast prefix-list export` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast prefix-list import` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast remove-private-as all` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast route-map export` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast route-map import` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast route-reflector-client` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast route-server-client` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast soft-reconfiguration inbound` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast unsuppress-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-unicast weight` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn addpath-tx-all` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn addpath-tx-per-as` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn allowas-in number` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn as-override` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn attribute-unchanged as-path` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn attribute-unchanged med` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn attribute-unchanged next-hop` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn conditionally-advertise advertise-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn conditionally-advertise exist-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn conditionally-advertise non-exist-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn disable-send-community extended` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn disable-send-community standard` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn distribute-list export` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn distribute-list import` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn filter-list export` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn filter-list import` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn maximum-prefix` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn maximum-prefix-out` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn nexthop-local unchanged` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn nexthop-self force` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn prefix-list export` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn prefix-list import` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn remove-private-as all` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn route-map export` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn route-map import` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn route-reflector-client` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn route-server-client` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn soft-reconfiguration inbound` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn unsuppress-map` (2 places)
- `protocols bgp peer-group <v> address-family ipv6-vpn weight` (2 places)
- `protocols bgp peer-group <v> address-family l2vpn-evpn allowas-in number` (2 places)
- `protocols bgp peer-group <v> address-family l2vpn-evpn attribute-unchanged as-path` (2 places)
- `protocols bgp peer-group <v> address-family l2vpn-evpn attribute-unchanged med` (2 places)
- `protocols bgp peer-group <v> address-family l2vpn-evpn attribute-unchanged next-hop` (2 places)
- `protocols bgp peer-group <v> address-family l2vpn-evpn nexthop-self force` (2 places)
- `protocols bgp peer-group <v> address-family l2vpn-evpn route-map export` (2 places)
- `protocols bgp peer-group <v> address-family l2vpn-evpn route-map import` (2 places)
- `protocols bgp peer-group <v> address-family l2vpn-evpn route-reflector-client` (2 places)
- `protocols bgp peer-group <v> address-family l2vpn-evpn route-server-client` (2 places)
- `protocols bgp peer-group <v> address-family l2vpn-evpn soft-reconfiguration inbound` (2 places)
- `protocols bgp peer-group <v> address-family link-state` (2 places)
- `protocols bgp peer-group <v> bfd check-control-plane-failure` (2 places)
- `protocols bgp peer-group <v> bfd profile` (2 places)
- `protocols bgp peer-group <v> bfd strict hold-time` (2 places)
- `protocols bgp peer-group <v> capability dynamic` (2 places)
- `protocols bgp peer-group <v> capability extended-nexthop` (2 places)
- `protocols bgp peer-group <v> capability software-version` (2 places)
- `protocols bgp peer-group <v> description` (2 places)
- `protocols bgp peer-group <v> disable-capability-negotiation` (2 places)
- `protocols bgp peer-group <v> disable-connected-check` (2 places)
- `protocols bgp peer-group <v> ebgp-multihop` (2 places)
- `protocols bgp peer-group <v> graceful-restart` (2 places)
- `protocols bgp peer-group <v> local-as <v>` (2 places)
- `protocols bgp peer-group <v> local-as <v> no-prepend replace-as` (2 places)
- `protocols bgp peer-group <v> local-role <v>` (2 places)
- `protocols bgp peer-group <v> local-role <v> strict` (2 places)
- `protocols bgp peer-group <v> override-capability` (2 places)
- `protocols bgp peer-group <v> passive` (2 places)
- `protocols bgp peer-group <v> path-attribute discard` (2 places)
- `protocols bgp peer-group <v> path-attribute treat-as-withdraw` (2 places)
- `protocols bgp peer-group <v> port` (2 places)
- `protocols bgp peer-group <v> shutdown` (2 places)
- `protocols bgp peer-group <v> solo` (2 places)
- `protocols bgp peer-group <v> ttl-security hops` (2 places)
- `protocols bgp peer-group <v> update-source` (2 places)
- `protocols failover route <v> dhcp-interface <v> check policy` (2 places)
- `protocols failover route <v> dhcp-interface <v> check port` (2 places)
- `protocols failover route <v> dhcp-interface <v> check target <v> interface` (2 places)
- `protocols failover route <v> dhcp-interface <v> check target <v> vrf` (2 places)
- `protocols failover route <v> dhcp-interface <v> check timeout` (2 places)
- `protocols failover route <v> dhcp-interface <v> interface` (2 places)
- `protocols failover route <v> dhcp-interface <v> onlink` (2 places)
- `protocols failover route <v> next-hop <v>`
- `protocols failover route <v> next-hop <v> check policy`
- `protocols failover route <v> next-hop <v> check port` (2 places)
- `protocols failover route <v> next-hop <v> check target <v>`
- `protocols failover route <v> next-hop <v> check target <v> interface` (2 places)
- `protocols failover route <v> next-hop <v> check target <v> vrf` (2 places)
- `protocols failover route <v> next-hop <v> check timeout`
- `protocols failover route <v> next-hop <v> check type`
- `protocols failover route <v> next-hop <v> interface`
- `protocols failover route <v> next-hop <v> metric`
- `protocols failover route <v> next-hop <v> onlink` (2 places)
- `protocols isis advertise-high-metrics` (2 places)
- `protocols isis area-password md5` (2 places)
- `protocols isis area-password plaintext-password` (2 places)
- `protocols isis default-information originate ipv4 level-1 always` (2 places)
- `protocols isis default-information originate ipv4 level-1 metric` (2 places)
- `protocols isis default-information originate ipv4 level-1 route-map` (2 places)
- `protocols isis default-information originate ipv4 level-2 always` (2 places)
- `protocols isis default-information originate ipv4 level-2 metric` (2 places)
- `protocols isis default-information originate ipv4 level-2 route-map` (2 places)
- `protocols isis default-information originate ipv6 level-1 always` (2 places)
- `protocols isis default-information originate ipv6 level-1 metric` (2 places)
- `protocols isis default-information originate ipv6 level-1 route-map` (2 places)
- `protocols isis default-information originate ipv6 level-2 metric` (2 places)
- `protocols isis default-information originate ipv6 level-2 route-map` (2 places)
- `protocols isis distribute link-state` (2 places)
- `protocols isis domain-password md5` (2 places)
- `protocols isis dynamic-hostname` (2 places)
- `protocols isis fast-reroute lfa local load-sharing disable level-1` (2 places)
- `protocols isis fast-reroute lfa local load-sharing disable level-2` (2 places)
- `protocols isis fast-reroute lfa local priority-limit critical level-1` (2 places)
- `protocols isis fast-reroute lfa local priority-limit critical level-2` (2 places)
- `protocols isis fast-reroute lfa local priority-limit high level-2` (2 places)
- `protocols isis fast-reroute lfa local priority-limit medium level-1` (2 places)
- `protocols isis fast-reroute lfa local priority-limit medium level-2` (2 places)
- `protocols isis fast-reroute lfa local tiebreaker downstream index <v>` (2 places)
- `protocols isis fast-reroute lfa local tiebreaker downstream index <v> level-1` (2 places)
- `protocols isis fast-reroute lfa local tiebreaker downstream index <v> level-2` (2 places)
- `protocols isis fast-reroute lfa local tiebreaker node-protecting index <v>` (2 places)
- `protocols isis fast-reroute lfa local tiebreaker node-protecting index <v> level-1` (2 places)
- `protocols isis fast-reroute lfa local tiebreaker node-protecting index <v> level-2` (2 places)
- `protocols isis fast-reroute lfa remote prefix-list <v> level-1` (2 places)
- `protocols isis fast-reroute lfa remote prefix-list <v> level-2` (2 places)
- `protocols isis interface <v> bfd profile` (2 places)
- `protocols isis interface <v> circuit-type` (2 places)
- `protocols isis interface <v> fast-reroute lfa level-2 enable` (2 places)
- `protocols isis interface <v> fast-reroute lfa level-2 exclude interface` (2 places)
- `protocols isis interface <v> fast-reroute remote-lfa level-1 maximum-metric` (2 places)
- `protocols isis interface <v> fast-reroute remote-lfa level-2 maximum-metric` (2 places)
- `protocols isis interface <v> fast-reroute remote-lfa level-2 tunnel mpls-ldp` (2 places)
- `protocols isis interface <v> fast-reroute ti-lfa level-1 node-protection link-fallback` (2 places)
- `protocols isis interface <v> fast-reroute ti-lfa level-2 node-protection link-fallback` (2 places)
- `protocols isis interface <v> hello-multiplier` (2 places)
- `protocols isis interface <v> hello-padding` (2 places)
- `protocols isis interface <v> ldp-sync disable` (2 places)
- `protocols isis interface <v> no-three-way-handshake` (2 places)
- `protocols isis interface <v> passive` (2 places)
- `protocols isis interface <v> password plaintext-password` (2 places)
- `protocols isis interface <v> psnp-interval` (2 places)
- `protocols isis ldp-sync holddown` (2 places)
- `protocols isis lsp-gen-interval` (2 places)
- `protocols isis redistribute ipv4 babel level-1 metric` (2 places)
- `protocols isis redistribute ipv4 babel level-1 route-map` (2 places)
- `protocols isis redistribute ipv4 babel level-2 metric` (2 places)
- `protocols isis redistribute ipv4 babel level-2 route-map` (2 places)
- `protocols isis redistribute ipv4 bgp level-1 metric` (2 places)
- `protocols isis redistribute ipv4 bgp level-1 route-map` (2 places)
- `protocols isis redistribute ipv4 bgp level-2 metric` (2 places)
- `protocols isis redistribute ipv4 bgp level-2 route-map` (2 places)
- `protocols isis redistribute ipv4 connected level-1 metric` (2 places)
- `protocols isis redistribute ipv4 connected level-1 route-map` (2 places)
- `protocols isis redistribute ipv4 connected level-2 metric` (2 places)
- `protocols isis redistribute ipv4 connected level-2 route-map` (2 places)
- `protocols isis redistribute ipv4 kernel level-1 metric` (2 places)
- `protocols isis redistribute ipv4 kernel level-1 route-map` (2 places)
- `protocols isis redistribute ipv4 kernel level-2 metric` (2 places)
- `protocols isis redistribute ipv4 kernel level-2 route-map` (2 places)
- `protocols isis redistribute ipv4 nhrp level-1 metric` (2 places)
- `protocols isis redistribute ipv4 nhrp level-1 route-map` (2 places)
- `protocols isis redistribute ipv4 nhrp level-2 metric` (2 places)
- `protocols isis redistribute ipv4 nhrp level-2 route-map` (2 places)
- `protocols isis redistribute ipv4 ospf level-1 metric` (2 places)
- `protocols isis redistribute ipv4 ospf level-1 route-map` (2 places)
- `protocols isis redistribute ipv4 ospf level-2 metric` (2 places)
- `protocols isis redistribute ipv4 ospf level-2 route-map` (2 places)
- `protocols isis redistribute ipv4 rip level-1 metric` (2 places)
- `protocols isis redistribute ipv4 rip level-1 route-map` (2 places)
- `protocols isis redistribute ipv4 rip level-2 metric` (2 places)
- `protocols isis redistribute ipv4 rip level-2 route-map` (2 places)
- `protocols isis redistribute ipv4 static level-1 metric` (2 places)
- `protocols isis redistribute ipv4 static level-1 route-map` (2 places)
- `protocols isis redistribute ipv6 babel level-1 metric` (2 places)
- `protocols isis redistribute ipv6 babel level-1 route-map` (2 places)
- `protocols isis redistribute ipv6 babel level-2 metric` (2 places)
- `protocols isis redistribute ipv6 babel level-2 route-map` (2 places)
- `protocols isis redistribute ipv6 bgp level-1 metric` (2 places)
- `protocols isis redistribute ipv6 bgp level-1 route-map` (2 places)
- `protocols isis redistribute ipv6 bgp level-2 metric` (2 places)
- `protocols isis redistribute ipv6 bgp level-2 route-map` (2 places)
- `protocols isis redistribute ipv6 connected level-1 metric` (2 places)
- `protocols isis redistribute ipv6 connected level-1 route-map` (2 places)
- `protocols isis redistribute ipv6 connected level-2 metric` (2 places)
- `protocols isis redistribute ipv6 connected level-2 route-map` (2 places)
- `protocols isis redistribute ipv6 kernel level-1 metric` (2 places)
- `protocols isis redistribute ipv6 kernel level-1 route-map` (2 places)
- `protocols isis redistribute ipv6 kernel level-2 metric` (2 places)
- `protocols isis redistribute ipv6 kernel level-2 route-map` (2 places)
- `protocols isis redistribute ipv6 ospf6 level-1 metric` (2 places)
- `protocols isis redistribute ipv6 ospf6 level-1 route-map` (2 places)
- `protocols isis redistribute ipv6 ospf6 level-2 metric` (2 places)
- `protocols isis redistribute ipv6 ospf6 level-2 route-map` (2 places)
- `protocols isis redistribute ipv6 ripng level-1 metric` (2 places)
- `protocols isis redistribute ipv6 ripng level-1 route-map` (2 places)
- `protocols isis redistribute ipv6 ripng level-2 metric` (2 places)
- `protocols isis redistribute ipv6 ripng level-2 route-map` (2 places)
- `protocols isis redistribute ipv6 static level-1 metric` (2 places)
- `protocols isis redistribute ipv6 static level-1 route-map` (2 places)
- `protocols isis redistribute ipv6 static level-2 metric` (2 places)
- `protocols isis redistribute ipv6 static level-2 route-map` (2 places)
- `protocols isis segment-routing maximum-label-depth` (2 places)
- `protocols isis segment-routing prefix <v> absolute explicit-null` (2 places)
- `protocols isis segment-routing prefix <v> index explicit-null` (2 places)
- `protocols isis segment-routing srv6 locator` (2 places)
- `protocols isis segment-routing srv6 node-msd max-end-d` (2 places)
- `protocols isis segment-routing srv6 node-msd max-end-pop` (2 places)
- `protocols isis segment-routing srv6 node-msd max-h-encaps` (2 places)
- `protocols isis spf-interval` (2 places)
- `protocols mpls ldp allocation ipv4 access-list`
- `protocols mpls ldp allocation ipv6 access-list6`
- `protocols mpls ldp discovery hello-ipv6-holdtime`
- `protocols mpls ldp discovery hello-ipv6-interval`
- `protocols mpls ldp discovery session-ipv4-holdtime`
- `protocols mpls ldp discovery session-ipv6-holdtime`
- `protocols mpls ldp discovery transport-ipv6-address`
- `protocols mpls ldp export ipv4 explicit-null`
- `protocols mpls ldp export ipv4 export-filter filter-access-list`
- `protocols mpls ldp export ipv4 export-filter neighbor-access-list`
- `protocols mpls ldp export ipv6 explicit-null`
- `protocols mpls ldp export ipv6 export-filter filter-access-list6`
- `protocols mpls ldp export ipv6 export-filter neighbor-access-list6`
- `protocols mpls ldp import ipv4 import-filter neighbor-access-list`
- `protocols mpls ldp import ipv6 import-filter filter-access-list6`
- `protocols mpls ldp import ipv6 import-filter neighbor-access-list6`
- `protocols mpls ldp interface <v> disable-establish-hello`
- `protocols mpls ldp neighbor <v> ttl-security`
- `protocols mpls ldp parameters cisco-interop-tlv`
- `protocols mpls ldp parameters transport-prefer-ipv4`
- `protocols mpls ldp targeted-neighbor ipv4 enable`
- `protocols mpls ldp targeted-neighbor ipv4 hello-holdtime`
- `protocols mpls ldp targeted-neighbor ipv4 hello-interval`
- `protocols mpls ldp targeted-neighbor ipv6 address`
- `protocols mpls ldp targeted-neighbor ipv6 enable`
- `protocols mpls ldp targeted-neighbor ipv6 hello-holdtime`
- `protocols mpls ldp targeted-neighbor ipv6 hello-interval`
- `protocols mpls parameters no-propagate-ttl`
- `protocols openfabric domain <v> domain-password md5`
- `protocols openfabric domain <v> interface <v> hello-multiplier`
- `protocols openfabric domain <v> interface <v> metric`
- `protocols openfabric domain <v> interface <v> password md5`
- `protocols openfabric domain <v> interface <v> psnp-interval`
- `protocols openfabric domain <v> log-adjacency-changes`
- `protocols openfabric domain <v> lsp-gen-interval`
- `protocols openfabric domain <v> lsp-refresh-interval`
- `protocols openfabric domain <v> max-lsp-lifetime`
- `protocols openfabric domain <v> purge-originator`
- `protocols openfabric domain <v> set-overload-bit`
- `protocols openfabric domain <v> spf-interval`
- `protocols ospf aggregation timer` (2 places)
- `protocols ospf area <v> area-type nssa default-cost` (2 places)
- `protocols ospf area <v> area-type stub default-cost` (2 places)
- `protocols ospf area <v> export-list` (2 places)
- `protocols ospf area <v> range <v> not-advertise` (2 places)
- `protocols ospf area <v> range <v> substitute` (2 places)
- `protocols ospf area <v> virtual-link <v> authentication null` (2 places)
- `protocols ospf area <v> virtual-link <v> authentication plaintext-password` (2 places)
- `protocols ospf area <v> virtual-link <v> retransmit-interval` (2 places)
- `protocols ospf area <v> virtual-link <v> retransmit-window` (2 places)
- `protocols ospf area <v> virtual-link <v> transmit-delay` (2 places)
- `protocols ospf auto-cost reference-bandwidth` (2 places)
- `protocols ospf compatible rfc7474` (2 places)
- `protocols ospf default-information originate always` (2 places)
- `protocols ospf default-information originate metric` (2 places)
- `protocols ospf default-information originate metric-type` (2 places)
- `protocols ospf default-information originate route-map` (2 places)
- `protocols ospf default-metric` (2 places)
- `protocols ospf distance global` (2 places)
- `protocols ospf distance ospf inter-area` (2 places)
- `protocols ospf distance ospf intra-area` (2 places)
- `protocols ospf graceful-restart grace-period` (2 places)
- `protocols ospf graceful-restart helper enable router-id` (2 places)
- `protocols ospf graceful-restart helper no-strict-lsa-checking` (2 places)
- `protocols ospf graceful-restart helper planned-only` (2 places)
- `protocols ospf graceful-restart helper supported-grace-time` (2 places)
- `protocols ospf interface <v> area` (2 places)
- `protocols ospf interface <v> authentication null` (2 places)
- `protocols ospf interface <v> authentication plaintext-password` (2 places)
- `protocols ospf interface <v> bfd profile` (2 places)
- `protocols ospf interface <v> dead-interval` (2 places)
- `protocols ospf interface <v> hello-interval` (2 places)
- `protocols ospf interface <v> ldp-sync holddown` (2 places)
- `protocols ospf interface <v> mtu-ignore` (2 places)
- `protocols ospf interface <v> network` (2 places)
- `protocols ospf interface <v> priority` (2 places)
- `protocols ospf interface <v> retransmit-window` (2 places)
- `protocols ospf ldp-sync holddown` (2 places)
- `protocols ospf max-metric router-lsa administrative` (2 places)
- `protocols ospf max-metric router-lsa on-shutdown` (2 places)
- `protocols ospf mpls-te enable` (2 places)
- `protocols ospf mpls-te router-address` (2 places)
- `protocols ospf neighbor <v> poll-interval` (2 places)
- `protocols ospf parameters router-id` (2 places)
- `protocols ospf redistribute babel metric` (2 places)
- `protocols ospf redistribute babel metric-type` (2 places)
- `protocols ospf redistribute babel route-map` (2 places)
- `protocols ospf redistribute bgp metric` (2 places)
- `protocols ospf redistribute bgp metric-type` (2 places)
- `protocols ospf redistribute bgp route-map` (2 places)
- `protocols ospf redistribute connected metric` (2 places)
- `protocols ospf redistribute connected metric-type` (2 places)
- `protocols ospf redistribute connected route-map` (2 places)
- `protocols ospf redistribute isis metric` (2 places)
- `protocols ospf redistribute isis metric-type` (2 places)
- `protocols ospf redistribute isis route-map` (2 places)
- `protocols ospf redistribute kernel metric` (2 places)
- `protocols ospf redistribute kernel metric-type` (2 places)
- `protocols ospf redistribute kernel route-map` (2 places)
- `protocols ospf redistribute nhrp metric` (2 places)
- `protocols ospf redistribute nhrp metric-type` (2 places)
- `protocols ospf redistribute nhrp route-map` (2 places)
- `protocols ospf redistribute rip metric` (2 places)
- `protocols ospf redistribute rip metric-type` (2 places)
- `protocols ospf redistribute rip route-map` (2 places)
- `protocols ospf redistribute static metric` (2 places)
- `protocols ospf redistribute table <v>` (2 places)
- `protocols ospf redistribute table <v> metric` (2 places)
- `protocols ospf redistribute table <v> metric-type` (2 places)
- `protocols ospf redistribute table <v> route-map` (2 places)
- `protocols ospf segment-routing local-block high-label-value` (2 places)
- `protocols ospf segment-routing local-block low-label-value` (2 places)
- `protocols ospf segment-routing maximum-label-depth` (2 places)
- `protocols ospf segment-routing prefix <v> index explicit-null` (2 places)
- `protocols ospf segment-routing prefix <v> index no-php-flag` (2 places)
- `protocols ospf summary-address <v> no-advertise` (2 places)
- `protocols ospf timers throttle spf initial-holdtime` (2 places)
- `protocols ospf timers throttle spf max-holdtime` (2 places)
- `protocols ospfv3 area <v> area-type nssa default-information-originate` (2 places)
- `protocols ospfv3 area <v> area-type nssa no-summary` (2 places)
- `protocols ospfv3 area <v> area-type stub no-summary` (2 places)
- `protocols ospfv3 area <v> import-list` (2 places)
- `protocols ospfv3 area <v> range <v> not-advertise` (2 places)
- `protocols ospfv3 auto-cost reference-bandwidth` (2 places)
- `protocols ospfv3 default-information originate always` (2 places)
- `protocols ospfv3 default-information originate metric` (2 places)
- `protocols ospfv3 default-information originate metric-type` (2 places)
- `protocols ospfv3 default-information originate route-map` (2 places)
- `protocols ospfv3 distance global` (2 places)
- `protocols ospfv3 distance ospfv3 external` (2 places)
- `protocols ospfv3 distance ospfv3 inter-area` (2 places)
- `protocols ospfv3 distance ospfv3 intra-area` (2 places)
- `protocols ospfv3 graceful-restart grace-period` (2 places)
- `protocols ospfv3 graceful-restart helper planned-only` (2 places)
- `protocols ospfv3 graceful-restart helper supported-grace-time` (2 places)
- `protocols ospfv3 interface <v> bfd profile` (2 places)
- `protocols ospfv3 interface <v> cost` (2 places)
- `protocols ospfv3 interface <v> dead-interval` (2 places)
- `protocols ospfv3 interface <v> hello-interval` (2 places)
- `protocols ospfv3 interface <v> mtu-ignore` (2 places)
- `protocols ospfv3 interface <v> network` (2 places)
- `protocols ospfv3 interface <v> priority` (2 places)
- `protocols ospfv3 interface <v> retransmit-interval` (2 places)
- `protocols ospfv3 interface <v> transmit-delay` (2 places)
- `protocols ospfv3 log-adjacency-changes detail` (2 places)
- `protocols ospfv3 parameters router-id` (2 places)
- `protocols ospfv3 redistribute babel metric` (2 places)
- `protocols ospfv3 redistribute babel metric-type` (2 places)
- `protocols ospfv3 redistribute babel route-map` (2 places)
- `protocols ospfv3 redistribute bgp metric` (2 places)
- `protocols ospfv3 redistribute bgp metric-type` (2 places)
- `protocols ospfv3 redistribute bgp route-map` (2 places)
- `protocols ospfv3 redistribute connected metric` (2 places)
- `protocols ospfv3 redistribute connected metric-type` (2 places)
- `protocols ospfv3 redistribute connected route-map` (2 places)
- `protocols ospfv3 redistribute isis metric` (2 places)
- `protocols ospfv3 redistribute isis metric-type` (2 places)
- `protocols ospfv3 redistribute isis route-map` (2 places)
- `protocols ospfv3 redistribute kernel metric` (2 places)
- `protocols ospfv3 redistribute kernel metric-type` (2 places)
- `protocols ospfv3 redistribute kernel route-map` (2 places)
- `protocols ospfv3 redistribute ripng metric` (2 places)
- `protocols ospfv3 redistribute ripng metric-type` (2 places)
- `protocols ospfv3 redistribute ripng route-map` (2 places)
- `protocols ospfv3 redistribute static metric` (2 places)
- `protocols ospfv3 redistribute static metric-type` (2 places)
- `protocols ospfv3 redistribute static route-map` (2 places)
- `protocols pim igmp watermark-warning`
- `protocols pim interface <v> bfd profile`
- `protocols pim interface <v> igmp join <v>`
- `protocols pim interface <v> igmp join <v> source-address`
- `protocols pim interface <v> igmp query-interval`
- `protocols pim interface <v> igmp query-max-response-time`
- `protocols pim interface <v> igmp version`
- `protocols pim interface <v> no-bsm`
- `protocols pim interface <v> no-unicast-bsm`
- `protocols pim interface <v> source-address`
- `protocols pim keep-alive-timer`
- `protocols pim no-v6-secondary`
- `protocols pim packets`
- `protocols pim register-suppress-time`
- `protocols pim spt-switchover infinity-and-beyond prefix-list`
- `protocols pim ssm prefix-list`
- `protocols pim6 interface <v> mld version`
- `protocols pim6 interface <v> no-bsm`
- `protocols pim6 interface <v> no-unicast-bsm`
- `protocols pim6 join-prune-interval`
- `protocols pim6 keep-alive-timer`
- `protocols pim6 packets`
- `protocols pim6 register-suppress-time`
- `protocols pim6 rp address <v> prefix-list6`
- `protocols pim6 rp keep-alive-timer`
- `protocols rip default-distance`
- `protocols rip default-information originate`
- `protocols rip default-metric`
- `protocols rip distribute-list access-list in`
- `protocols rip distribute-list access-list out`
- `protocols rip distribute-list interface <v> access-list in`
- `protocols rip distribute-list interface <v> access-list out`
- `protocols rip distribute-list interface <v> prefix-list out`
- `protocols rip distribute-list prefix-list in`
- `protocols rip distribute-list prefix-list out`
- `protocols rip interface <v> authentication plaintext-password`
- `protocols rip interface <v> send version`
- `protocols rip interface <v> split-horizon disable`
- `protocols rip interface <v> split-horizon poison-reverse`
- `protocols rip neighbor`
- `protocols rip network`
- `protocols rip network-distance <v> access-list`
- `protocols rip redistribute babel metric`
- `protocols rip redistribute babel route-map`
- `protocols rip redistribute bgp metric`
- `protocols rip redistribute bgp route-map`
- `protocols rip redistribute connected route-map`
- `protocols rip redistribute isis metric`
- `protocols rip redistribute isis route-map`
- `protocols rip redistribute kernel metric`
- `protocols rip redistribute kernel route-map`
- `protocols rip redistribute nhrp metric`
- `protocols rip redistribute nhrp route-map`
- `protocols rip redistribute ospf metric`
- `protocols rip redistribute ospf route-map`
- `protocols rip redistribute static metric`
- `protocols rip redistribute static route-map`
- `protocols rip route-map`
- `protocols rip timers garbage-collection`
- `protocols rip version`
- `protocols ripng default-information originate`
- `protocols ripng default-metric`
- `protocols ripng distribute-list access-list in`
- `protocols ripng distribute-list access-list out`
- `protocols ripng distribute-list interface <v> access-list in`
- `protocols ripng distribute-list interface <v> access-list out`
- `protocols ripng distribute-list interface <v> prefix-list out`
- `protocols ripng distribute-list prefix-list in`
- `protocols ripng distribute-list prefix-list out`
- `protocols ripng interface <v> split-horizon disable`
- `protocols ripng interface <v> split-horizon poison-reverse`
- `protocols ripng network`
- `protocols ripng passive-interface`
- `protocols ripng redistribute babel metric`
- `protocols ripng redistribute babel route-map`
- `protocols ripng redistribute bgp metric`
- `protocols ripng redistribute bgp route-map`
- `protocols ripng redistribute connected metric`
- `protocols ripng redistribute connected route-map`
- `protocols ripng redistribute kernel metric`
- `protocols ripng redistribute kernel route-map`
- `protocols ripng redistribute ospfv3 metric`
- `protocols ripng redistribute ospfv3 route-map`
- `protocols ripng redistribute static metric`
- `protocols ripng redistribute static route-map`
- `protocols ripng route-map`
- `protocols ripng timers garbage-collection`
- `protocols ripng timers timeout`
- `protocols ripng timers update`
- `protocols rpki cache <v> source-address` (2 places)
- `protocols rpki retry-interval` (2 places)
- `protocols segment-routing srv6 locator <v> func-bits`
- `protocols segment-routing traffic-engineering database-import-protocol isis`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai adjacency ipv6 destination-identifier`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai adjacency ipv6 source-identifier`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv4 prefix-identifier <v> algorithm strict-spf`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv6 prefix-identifier <v>`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv6 prefix-identifier <v> algorithm spf`
- `protocols segment-routing traffic-engineering segment-list <v> index <v> nai prefix ipv6 prefix-identifier <v> algorithm strict-spf`
- `protocols static mroute <v> interface <v>`
- `protocols static mroute <v> interface <v> disable`
- `protocols static mroute <v> interface <v> distance`
- `protocols static mroute <v> next-hop <v> disable`
- `protocols static route <v> blackhole disable` (2 places)
- `protocols static route <v> dhcp-interface` (2 places)
- `protocols static route <v> interface <v> disable` (2 places)
- `protocols static route <v> interface <v> distance` (2 places)
- `protocols static route <v> interface <v> segments` (2 places)
- `protocols static route <v> interface <v> vrf` (2 places)
- `protocols static route <v> next-hop <v> segments` (2 places)
- `protocols static route6 <v> blackhole disable` (2 places)
- `protocols static route6 <v> blackhole distance` (2 places)
- `protocols static route6 <v> blackhole tag` (2 places)
- `protocols static route6 <v> description` (2 places)
- `protocols static route6 <v> interface <v>` (2 places)
- `protocols static route6 <v> interface <v> disable` (2 places)
- `protocols static route6 <v> interface <v> distance` (2 places)
- `protocols static route6 <v> interface <v> segments` (2 places)
- `protocols static route6 <v> interface <v> vrf` (2 places)
- `protocols static route6 <v> next-hop <v> bfd multi-hop source-address` (2 places)
- `protocols static route6 <v> next-hop <v> bfd profile` (2 places)
- `protocols static route6 <v> next-hop <v> disable` (2 places)
- `protocols static route6 <v> next-hop <v> distance` (2 places)
- `protocols static route6 <v> next-hop <v> segments` (2 places)
- `protocols static route6 <v> next-hop <v> vrf` (2 places)
- `protocols static route6 <v> reject disable` (2 places)
- `protocols static route6 <v> reject distance` (2 places)
- `protocols static route6 <v> reject tag` (2 places)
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
- `vrf name <v> protocols bgp address-family ipv4-flowspec local-install interface`
- `vrf name <v> protocols bgp address-family ipv4-labeled-unicast maximum-paths ebgp`
- `vrf name <v> protocols bgp address-family ipv4-labeled-unicast network <v>`
- `vrf name <v> protocols bgp address-family ipv4-multicast aggregate-address <v>`
- `vrf name <v> protocols bgp address-family ipv4-multicast distance external`
- `vrf name <v> protocols bgp address-family ipv4-multicast distance internal`
- `vrf name <v> protocols bgp address-family ipv4-multicast distance local`
- `vrf name <v> protocols bgp address-family ipv4-unicast aggregate-address <v>`
- `vrf name <v> protocols bgp address-family ipv4-unicast aggregate-address <v> summary-only`
- `vrf name <v> protocols bgp address-family ipv4-unicast distance external`
- `vrf name <v> protocols bgp address-family ipv4-unicast distance internal`
- `vrf name <v> protocols bgp address-family ipv4-unicast distance local`
- `vrf name <v> protocols bgp address-family ipv4-unicast maximum-paths ebgp`
- `vrf name <v> protocols bgp address-family ipv4-unicast redistribute connected metric`
- `vrf name <v> protocols bgp address-family ipv4-unicast redistribute connected route-map`
- `vrf name <v> protocols bgp address-family ipv4-unicast redistribute table <v>`
- `vrf name <v> protocols bgp address-family ipv4-vpn network <v>`
- `vrf name <v> protocols bgp address-family ipv4-vpn network <v> label`
- `vrf name <v> protocols bgp address-family ipv4-vpn network <v> rd`
- `vrf name <v> protocols bgp address-family ipv6-labeled-unicast aggregate-address <v>`
- `vrf name <v> protocols bgp address-family ipv6-multicast network <v>`
- `vrf name <v> protocols bgp address-family ipv6-unicast network <v>`
- `vrf name <v> protocols bgp address-family l2vpn-evpn advertise-all-vni`
- `vrf name <v> protocols bgp address-family l2vpn-evpn advertise-default-gw`
- `vrf name <v> protocols bgp address-family l2vpn-evpn advertise-svi-ip`
- `vrf name <v> protocols bgp address-family l2vpn-evpn disable-ead-evi-rx`
- `vrf name <v> protocols bgp address-family l2vpn-evpn disable-ead-evi-tx`
- `vrf name <v> protocols bgp address-family l2vpn-evpn ead-es-frag evi-limit`
- `vrf name <v> protocols bgp address-family l2vpn-evpn ead-es-route-target export`
- `vrf name <v> protocols bgp address-family l2vpn-evpn flooding disable`
- `vrf name <v> protocols bgp address-family l2vpn-evpn mac-vrf soo`
- `vrf name <v> protocols bgp address-family l2vpn-evpn rd`
- `vrf name <v> protocols bgp address-family l2vpn-evpn route-target both`
- `vrf name <v> protocols bgp address-family l2vpn-evpn route-target import`
- `vrf name <v> protocols bgp address-family l2vpn-evpn rt-auto-derive`
- `vrf name <v> protocols bgp address-family l2vpn-evpn vni <v>`
- `vrf name <v> protocols bgp address-family l2vpn-evpn vni <v> route-target both`
- `vrf name <v> protocols bgp interface <v>`
- `vrf name <v> protocols bgp interface <v> mpls forwarding`
- `vrf name <v> protocols bgp interface <v> mpls l3vpn-multi-domain-switching`
- `vrf name <v> protocols bgp listen range <v>`
- `vrf name <v> protocols bgp listen range <v> peer-group`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv4-flowspec route-reflector-client`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv4-flowspec soft-reconfiguration inbound`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv4-labeled-unicast route-reflector-client`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv4-labeled-unicast soft-reconfiguration inbound`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv4-labeled-unicast weight`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv4-multicast route-reflector-client`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv4-multicast soft-reconfiguration inbound`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv4-multicast weight`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv4-unicast addpath-tx-all`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv4-unicast disable-send-community extended`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv4-unicast maximum-prefix`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv4-unicast route-map export`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv4-unicast weight`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv4-vpn route-reflector-client`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv4-vpn soft-reconfiguration inbound`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv4-vpn weight`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv6-flowspec route-reflector-client`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv6-flowspec soft-reconfiguration inbound`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv6-labeled-unicast route-reflector-client`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv6-labeled-unicast soft-reconfiguration inbound`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv6-labeled-unicast weight`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv6-multicast route-reflector-client`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv6-multicast soft-reconfiguration inbound`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv6-multicast weight`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv6-unicast allowas-in number`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv6-unicast attribute-unchanged med`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv6-unicast nexthop-local unchanged`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv6-vpn route-reflector-client`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv6-vpn soft-reconfiguration inbound`
- `vrf name <v> protocols bgp neighbor <v> address-family ipv6-vpn weight`
- `vrf name <v> protocols bgp neighbor <v> address-family l2vpn-evpn route-reflector-client`
- `vrf name <v> protocols bgp neighbor <v> address-family l2vpn-evpn soft-reconfiguration inbound`
- `vrf name <v> protocols bgp neighbor <v> address-family link-state`
- `vrf name <v> protocols bgp neighbor <v> capability extended-nexthop`
- `vrf name <v> protocols bgp neighbor <v> description`
- `vrf name <v> protocols bgp neighbor <v> ebgp-multihop`
- `vrf name <v> protocols bgp neighbor <v> graceful-restart`
- `vrf name <v> protocols bgp neighbor <v> interface remote-as`
- `vrf name <v> protocols bgp neighbor <v> local-as <v>`
- `vrf name <v> protocols bgp neighbor <v> local-as <v> no-prepend replace-as`
- `vrf name <v> protocols bgp neighbor <v> local-role <v>`
- `vrf name <v> protocols bgp neighbor <v> password`
- `vrf name <v> protocols bgp neighbor <v> path-attribute discard`
- `vrf name <v> protocols bgp neighbor <v> peer-group`
- `vrf name <v> protocols bgp neighbor <v> port`
- `vrf name <v> protocols bgp neighbor <v> shutdown`
- `vrf name <v> protocols bgp neighbor <v> timers holdtime`
- `vrf name <v> protocols bgp neighbor <v> timers keepalive`
- `vrf name <v> protocols bgp neighbor <v> ttl-security hops`
- `vrf name <v> protocols bgp parameters as-notation`
- `vrf name <v> protocols bgp parameters bestpath med`
- `vrf name <v> protocols bgp parameters bestpath peer-type multipath-relax`
- `vrf name <v> protocols bgp parameters cluster-id`
- `vrf name <v> protocols bgp parameters confederation identifier`
- `vrf name <v> protocols bgp parameters confederation peers`
- `vrf name <v> protocols bgp parameters dampening half-life`
- `vrf name <v> protocols bgp parameters dampening max-suppress-time`
- `vrf name <v> protocols bgp parameters dampening re-use`
- `vrf name <v> protocols bgp parameters dampening start-suppress-time`
- `vrf name <v> protocols bgp parameters default local-pref`
- `vrf name <v> protocols bgp parameters deterministic-med`
- `vrf name <v> protocols bgp parameters ebgp-requires-policy`
- `vrf name <v> protocols bgp parameters graceful-shutdown`
- `vrf name <v> protocols bgp parameters log-neighbor-changes`
- `vrf name <v> protocols bgp parameters minimum-holdtime`
- `vrf name <v> protocols bgp parameters no-ipv6-auto-ra`
- `vrf name <v> protocols bgp parameters router-id`
- `vrf name <v> protocols bgp parameters suppress-fib-pending`
- `vrf name <v> protocols bgp parameters tcp-keepalive idle`
- `vrf name <v> protocols bgp parameters tcp-keepalive interval`
- `vrf name <v> protocols bgp parameters tcp-keepalive probes`
- `vrf name <v> protocols bgp parameters update-delay max-delay`
- `vrf name <v> protocols bgp peer-group <v>`
- `vrf name <v> protocols bgp peer-group <v> address-family ipv4-unicast prefix-list import`
- `vrf name <v> protocols bgp peer-group <v> password`
- `vrf name <v> protocols bgp peer-group <v> remote-as`
- `vrf name <v> protocols bgp sid vpn per-vrf export`
- `vrf name <v> protocols bgp srv6 locator`
- `vrf name <v> protocols bgp timers holdtime`
- `vrf name <v> protocols bgp timers keepalive`
- `vrf name <v> protocols failover route <v> dhcp-interface <v>`
- `vrf name <v> protocols failover route <v> dhcp-interface <v> check target <v>`
- `vrf name <v> protocols failover route <v> dhcp-interface <v> check type`
- `vrf name <v> protocols failover route <v> dhcp-interface <v> metric`
- `vrf name <v> protocols isis advertise-passive-only`
- `vrf name <v> protocols isis default-information originate ipv6 level-2 always`
- `vrf name <v> protocols isis fast-reroute lfa local priority-limit high level-1`
- `vrf name <v> protocols isis fast-reroute lfa local tiebreaker lowest-backup-metric index <v>`
- `vrf name <v> protocols isis fast-reroute lfa local tiebreaker lowest-backup-metric index <v> level-1`
- `vrf name <v> protocols isis fast-reroute lfa local tiebreaker lowest-backup-metric index <v> level-2`
- `vrf name <v> protocols isis fast-reroute lfa remote prefix-list <v>`
- `vrf name <v> protocols isis interface <v> fast-reroute lfa level-1 enable`
- `vrf name <v> protocols isis interface <v> fast-reroute lfa level-1 exclude interface`
- `vrf name <v> protocols isis interface <v> fast-reroute remote-lfa level-1 tunnel mpls-ldp`
- `vrf name <v> protocols isis interface <v> ldp-sync holddown`
- `vrf name <v> protocols isis interface <v> metric`
- `vrf name <v> protocols isis interface <v> priority`
- `vrf name <v> protocols isis log-adjacency-changes`
- `vrf name <v> protocols isis lsp-mtu`
- `vrf name <v> protocols isis lsp-refresh-interval`
- `vrf name <v> protocols isis max-lsp-lifetime`
- `vrf name <v> protocols isis metric-style`
- `vrf name <v> protocols isis purge-originator`
- `vrf name <v> protocols isis redistribute ipv4 static level-2 metric`
- `vrf name <v> protocols isis redistribute ipv4 static level-2 route-map`
- `vrf name <v> protocols isis segment-routing global-block high-label-value`
- `vrf name <v> protocols isis segment-routing global-block low-label-value`
- `vrf name <v> protocols isis segment-routing local-block high-label-value`
- `vrf name <v> protocols isis segment-routing local-block low-label-value`
- `vrf name <v> protocols isis segment-routing prefix <v>`
- `vrf name <v> protocols isis segment-routing prefix <v> absolute no-php-flag`
- `vrf name <v> protocols isis segment-routing prefix <v> absolute value`
- `vrf name <v> protocols isis segment-routing prefix <v> index no-php-flag`
- `vrf name <v> protocols isis segment-routing prefix <v> index value`
- `vrf name <v> protocols isis segment-routing srv6 interface`
- `vrf name <v> protocols isis segment-routing srv6 node-msd max-segs-left`
- `vrf name <v> protocols isis set-overload-bit`
- `vrf name <v> protocols isis spf-delay-ietf holddown`
- `vrf name <v> protocols isis spf-delay-ietf init-delay`
- `vrf name <v> protocols isis spf-delay-ietf long-delay`
- `vrf name <v> protocols isis spf-delay-ietf short-delay`
- `vrf name <v> protocols isis spf-delay-ietf time-to-learn`
- `vrf name <v> protocols isis topology`
- `vrf name <v> protocols isis traffic-engineering address`
- `vrf name <v> protocols isis traffic-engineering enable`
- `vrf name <v> protocols isis traffic-engineering export`
- `vrf name <v> protocols ospf access-list <v>`
- `vrf name <v> protocols ospf access-list <v> export`
- `vrf name <v> protocols ospf area <v> area-type nssa no-summary`
- `vrf name <v> protocols ospf area <v> area-type nssa translate`
- `vrf name <v> protocols ospf area <v> area-type stub no-summary`
- `vrf name <v> protocols ospf area <v> authentication`
- `vrf name <v> protocols ospf area <v> import-list`
- `vrf name <v> protocols ospf area <v> network`
- `vrf name <v> protocols ospf area <v> range <v>`
- `vrf name <v> protocols ospf area <v> range <v> cost`
- `vrf name <v> protocols ospf area <v> shortcut`
- `vrf name <v> protocols ospf capability opaque`
- `vrf name <v> protocols ospf compatible rfc1583`
- `vrf name <v> protocols ospf distance ospf external`
- `vrf name <v> protocols ospf interface <v> authentication md5 key-id <v>`
- `vrf name <v> protocols ospf interface <v> authentication md5 key-id <v> md5-key`
- `vrf name <v> protocols ospf interface <v> bandwidth`
- `vrf name <v> protocols ospf interface <v> cost`
- `vrf name <v> protocols ospf interface <v> hello-multiplier`
- `vrf name <v> protocols ospf interface <v> ldp-sync disable`
- `vrf name <v> protocols ospf interface <v> passive disable`
- `vrf name <v> protocols ospf interface <v> retransmit-interval`
- `vrf name <v> protocols ospf interface <v> transmit-delay`
- `vrf name <v> protocols ospf log-adjacency-changes detail`
- `vrf name <v> protocols ospf max-metric router-lsa on-startup`
- `vrf name <v> protocols ospf maximum-paths`
- `vrf name <v> protocols ospf neighbor <v>`
- `vrf name <v> protocols ospf neighbor <v> priority`
- `vrf name <v> protocols ospf parameters abr-type`
- `vrf name <v> protocols ospf parameters rfc1583-compatibility`
- `vrf name <v> protocols ospf passive-interface`
- `vrf name <v> protocols ospf redistribute static metric-type`
- `vrf name <v> protocols ospf redistribute static route-map`
- `vrf name <v> protocols ospf refresh timers`
- `vrf name <v> protocols ospf segment-routing global-block high-label-value`
- `vrf name <v> protocols ospf segment-routing global-block low-label-value`
- `vrf name <v> protocols ospf segment-routing prefix <v>`
- `vrf name <v> protocols ospf segment-routing prefix <v> index value`
- `vrf name <v> protocols ospf summary-address <v>`
- `vrf name <v> protocols ospf summary-address <v> tag`
- `vrf name <v> protocols ospf timers throttle spf delay`
- `vrf name <v> protocols ospfv3 area <v>`
- `vrf name <v> protocols ospfv3 area <v> export-list`
- `vrf name <v> protocols ospfv3 area <v> range <v>`
- `vrf name <v> protocols ospfv3 graceful-restart helper enable router-id`
- `vrf name <v> protocols ospfv3 graceful-restart helper lsa-check-disable`
- `vrf name <v> protocols ospfv3 interface <v>`
- `vrf name <v> protocols ospfv3 interface <v> area`
- `vrf name <v> protocols ospfv3 interface <v> ifmtu`
- `vrf name <v> protocols ospfv3 interface <v> instance-id`
- `vrf name <v> protocols ospfv3 interface <v> passive`
- `vrf name <v> protocols rpki cache <v> ssh key`
- `vrf name <v> protocols rpki cache <v> ssh username`
- `vrf name <v> protocols rpki expire-interval`
- `vrf name <v> protocols rpki polling-period`
- `vrf name <v> protocols static route <v> blackhole distance`
- `vrf name <v> protocols static route <v> blackhole tag`
- `vrf name <v> protocols static route <v> description`
- `vrf name <v> protocols static route <v> interface <v>`
- `vrf name <v> protocols static route <v> next-hop <v> bfd multi-hop source-address`
- `vrf name <v> protocols static route <v> next-hop <v> bfd profile`
- `vrf name <v> protocols static route <v> next-hop <v> disable`
- `vrf name <v> protocols static route <v> next-hop <v> distance`
- `vrf name <v> protocols static route <v> next-hop <v> vrf`
- `vrf name <v> protocols static route <v> reject disable`
- `vrf name <v> protocols static route <v> reject distance`
- `vrf name <v> protocols static route <v> reject tag`
- `vrf name <v> protocols static route6 <v> next-hop <v>`
- `vrf name <v> protocols static route6 <v> next-hop <v> interface`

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

<summary>QoS: 272 never tested</summary>

- `qos policy cake <v> ack-filter aggressive`
- `qos policy cake <v> description`
- `qos policy cake <v> flow-isolation blind`
- `qos policy cake <v> flow-isolation dst-host`
- `qos policy cake <v> flow-isolation dual-dst-host`
- `qos policy cake <v> flow-isolation host`
- `qos policy cake <v> flow-isolation src-host`
- `qos policy cake <v> flow-isolation triple-isolate`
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

<summary>High Availability: 52 never tested</summary>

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

<summary>Policy: 220 never tested</summary>

- `policy access-list <v> description`
- `policy access-list <v> rule <v> description`
- `policy access-list <v> rule <v> destination any`
- `policy access-list <v> rule <v> destination inverse-mask`
- `policy access-list <v> rule <v> destination network`
- `policy access-list6 <v> description`
- `policy access-list6 <v> rule <v> description`
- `policy access-list6 <v> rule <v> source any`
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
- `policy route-map <v> rule <v> continue`
- `policy route-map <v> rule <v> match as-path`
- `policy route-map <v> rule <v> match community exact-match`
- `policy route-map <v> rule <v> match evpn default-route`
- `policy route-map <v> rule <v> match evpn rd`
- `policy route-map <v> rule <v> match evpn route-type`
- `policy route-map <v> rule <v> match evpn vni`
- `policy route-map <v> rule <v> match extcommunity`
- `policy route-map <v> rule <v> match interface`
- `policy route-map <v> rule <v> match ip address prefix-len`
- `policy route-map <v> rule <v> match ip nexthop access-list`
- `policy route-map <v> rule <v> match ip nexthop address`
- `policy route-map <v> rule <v> match ip nexthop prefix-len`
- `policy route-map <v> rule <v> match ip nexthop prefix-list`
- `policy route-map <v> rule <v> match ip nexthop type`
- `policy route-map <v> rule <v> match ip route-source access-list`
- `policy route-map <v> rule <v> match ip route-source prefix-list`
- `policy route-map <v> rule <v> match ipv6 address access-list`
- `policy route-map <v> rule <v> match ipv6 address prefix-len`
- `policy route-map <v> rule <v> match ipv6 address prefix-list`
- `policy route-map <v> rule <v> match ipv6 nexthop access-list`
- `policy route-map <v> rule <v> match ipv6 nexthop address`
- `policy route-map <v> rule <v> match ipv6 nexthop prefix-list`
- `policy route-map <v> rule <v> match ipv6 nexthop type`
- `policy route-map <v> rule <v> match large-community large-community-list`
- `policy route-map <v> rule <v> match local-preference`
- `policy route-map <v> rule <v> match metric`
- `policy route-map <v> rule <v> match origin`
- `policy route-map <v> rule <v> match protocol`
- `policy route-map <v> rule <v> match rpki`
- `policy route-map <v> rule <v> match rpki-extcommunity`
- `policy route-map <v> rule <v> match source-peer`
- `policy route-map <v> rule <v> match tag`
- `policy route-map <v> rule <v> set aggregator as`
- `policy route-map <v> rule <v> set aggregator ip`
- `policy route-map <v> rule <v> set as-path exclude`
- `policy route-map <v> rule <v> set as-path prepend`
- `policy route-map <v> rule <v> set as-path prepend-last-as`
- `policy route-map <v> rule <v> set atomic-aggregate`
- `policy route-map <v> rule <v> set community delete`
- `policy route-map <v> rule <v> set community none`
- `policy route-map <v> rule <v> set community replace`
- `policy route-map <v> rule <v> set distance`
- `policy route-map <v> rule <v> set evpn gateway ipv4`
- `policy route-map <v> rule <v> set evpn gateway ipv6`
- `policy route-map <v> rule <v> set extcommunity bandwidth`
- `policy route-map <v> rule <v> set extcommunity bandwidth-non-transitive`
- `policy route-map <v> rule <v> set extcommunity none`
- `policy route-map <v> rule <v> set extcommunity soo`
- `policy route-map <v> rule <v> set ipv6-next-hop global`
- `policy route-map <v> rule <v> set ipv6-next-hop local`
- `policy route-map <v> rule <v> set ipv6-next-hop peer-address`
- `policy route-map <v> rule <v> set ipv6-next-hop prefer-global`
- `policy route-map <v> rule <v> set l3vpn-nexthop encapsulation gre`
- `policy route-map <v> rule <v> set large-community delete`
- `policy route-map <v> rule <v> set large-community none`
- `policy route-map <v> rule <v> set large-community replace`
- `policy route-map <v> rule <v> set local-preference`
- `policy route-map <v> rule <v> set metric-type`
- `policy route-map <v> rule <v> set origin`
- `policy route-map <v> rule <v> set originator-id`
- `policy route-map <v> rule <v> set src`
- `policy route-map <v> rule <v> set table`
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

<summary>Service: 781 never tested (1000 places)</summary>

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
- `service dhcp-server client-class <v> disable` (2 places)
- `service dhcp-server client-class <v> hostname substring value` (2 places)
- `service dhcp-server client-class <v> option bootfile-name` (2 places)
- `service dhcp-server client-class <v> option bootfile-server` (2 places)
- `service dhcp-server client-class <v> option bootfile-size` (2 places)
- `service dhcp-server client-class <v> option captive-portal` (2 places)
- `service dhcp-server client-class <v> option capwap-controller` (2 places)
- `service dhcp-server client-class <v> option client-prefix-length` (2 places)
- `service dhcp-server client-class <v> option default-router` (2 places)
- `service dhcp-server client-class <v> option domain-name` (2 places)
- `service dhcp-server client-class <v> option domain-search` (2 places)
- `service dhcp-server client-class <v> option interface-mtu` (2 places)
- `service dhcp-server client-class <v> option ip-forwarding` (2 places)
- `service dhcp-server client-class <v> option ipv6-only-preferred` (2 places)
- `service dhcp-server client-class <v> option name-server` (2 places)
- `service dhcp-server client-class <v> option pop-server` (2 places)
- `service dhcp-server client-class <v> option server-identifier` (2 places)
- `service dhcp-server client-class <v> option smtp-server` (2 places)
- `service dhcp-server client-class <v> option static-route <v>` (2 places)
- `service dhcp-server client-class <v> option static-route <v> next-hop` (2 places)
- `service dhcp-server client-class <v> option tftp-server-name` (2 places)
- `service dhcp-server client-class <v> option time-offset` (2 places)
- `service dhcp-server client-class <v> option time-server` (2 places)
- `service dhcp-server client-class <v> option time-zone` (2 places)
- `service dhcp-server client-class <v> option vendor-option ubiquiti unifi-controller` (2 places)
- `service dhcp-server client-class <v> option wins-server` (2 places)
- `service dhcp-server client-class <v> option wpad-url` (2 places)
- `service dhcp-server client-class <v> vendor-class-id value` (2 places)
- `service dhcp-server dynamic-dns-update conflict-resolution` (2 places)
- `service dhcp-server dynamic-dns-update forward-domain <v> dns-server <v> port` (2 places)
- `service dhcp-server dynamic-dns-update generated-prefix` (2 places)
- `service dhcp-server dynamic-dns-update hostname-char-replacement` (2 places)
- `service dhcp-server dynamic-dns-update hostname-char-set` (2 places)
- `service dhcp-server dynamic-dns-update override-client-update` (2 places)
- `service dhcp-server dynamic-dns-update override-no-update` (2 places)
- `service dhcp-server dynamic-dns-update replace-client-name` (2 places)
- `service dhcp-server dynamic-dns-update reverse-domain <v>` (2 places)
- `service dhcp-server dynamic-dns-update reverse-domain <v> dns-server <v>` (2 places)
- `service dhcp-server dynamic-dns-update reverse-domain <v> dns-server <v> address` (2 places)
- `service dhcp-server dynamic-dns-update reverse-domain <v> dns-server <v> port` (2 places)
- `service dhcp-server dynamic-dns-update reverse-domain <v> key-name` (2 places)
- `service dhcp-server dynamic-dns-update send-updates` (2 places)
- `service dhcp-server dynamic-dns-update ttl-percent` (2 places)
- `service dhcp-server dynamic-dns-update update-on-renew` (2 places)
- `service dhcp-server high-availability ca-certificate` (2 places)
- `service dhcp-server high-availability certificate` (2 places)
- `service dhcp-server high-availability mode` (2 places)
- `service dhcp-server listen-address` (2 places)
- `service dhcp-server log-level` (2 places)
- `service dhcp-server shared-network-name <v> dynamic-dns-update conflict-resolution` (2 places)
- `service dhcp-server shared-network-name <v> dynamic-dns-update generated-prefix` (2 places)
- `service dhcp-server shared-network-name <v> dynamic-dns-update hostname-char-replacement` (2 places)
- `service dhcp-server shared-network-name <v> dynamic-dns-update hostname-char-set` (2 places)
- `service dhcp-server shared-network-name <v> dynamic-dns-update override-client-update` (2 places)
- `service dhcp-server shared-network-name <v> dynamic-dns-update override-no-update` (2 places)
- `service dhcp-server shared-network-name <v> dynamic-dns-update qualifying-suffix` (2 places)
- `service dhcp-server shared-network-name <v> dynamic-dns-update send-updates` (2 places)
- `service dhcp-server shared-network-name <v> dynamic-dns-update ttl-percent` (2 places)
- `service dhcp-server shared-network-name <v> dynamic-dns-update update-on-renew` (2 places)
- `service dhcp-server shared-network-name <v> option bootfile-size` (2 places)
- `service dhcp-server shared-network-name <v> option capwap-controller` (2 places)
- `service dhcp-server shared-network-name <v> option client-prefix-length` (2 places)
- `service dhcp-server shared-network-name <v> option ip-forwarding` (2 places)
- `service dhcp-server shared-network-name <v> option ipv6-only-preferred` (2 places)
- `service dhcp-server shared-network-name <v> option pop-server` (2 places)
- `service dhcp-server shared-network-name <v> option server-identifier` (2 places)
- `service dhcp-server shared-network-name <v> option smtp-server` (2 places)
- `service dhcp-server shared-network-name <v> option tftp-server-name` (2 places)
- `service dhcp-server shared-network-name <v> option time-server` (2 places)
- `service dhcp-server shared-network-name <v> option wins-server` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> client-class` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> description` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> disable` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> dynamic-dns-update conflict-resolution` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> dynamic-dns-update generated-prefix` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> dynamic-dns-update hostname-char-replacement` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> dynamic-dns-update hostname-char-set` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> dynamic-dns-update override-client-update` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> dynamic-dns-update override-no-update` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> dynamic-dns-update qualifying-suffix` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> dynamic-dns-update replace-client-name` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> dynamic-dns-update send-updates` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> dynamic-dns-update ttl-percent` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> dynamic-dns-update update-on-renew` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> ignore-client-id` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> option bootfile-name` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> option bootfile-server` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> option bootfile-size` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> option captive-portal` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> option capwap-controller` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> option client-prefix-length` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> option domain-name` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> option domain-search` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> option interface-mtu` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> option ip-forwarding` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> option ipv6-only-preferred` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> option name-server` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> option ntp-server` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> option pop-server` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> option server-identifier` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> option smtp-server` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> option static-route <v>` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> option static-route <v> next-hop` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> option tftp-server-name` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> option time-offset` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> option time-server` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> option time-zone` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> option vendor-option ubiquiti unifi-controller` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> option wins-server` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> option wpad-url` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> ping-check` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option bootfile-size` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option captive-portal` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option capwap-controller` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option client-prefix-length` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option default-router` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option domain-search` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option interface-mtu` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option ip-forwarding` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option ipv6-only-preferred` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option name-server` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option ntp-server` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option pop-server` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option server-identifier` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option smtp-server` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option static-route <v>` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option static-route <v> next-hop` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option tftp-server-name` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option time-offset` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option time-server` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option time-zone` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option vendor-option ubiquiti unifi-controller` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option wins-server` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> range <v> option wpad-url` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> description` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option bootfile-server` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option bootfile-size` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option captive-portal` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option capwap-controller` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option client-prefix-length` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option domain-name` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option domain-search` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option interface-mtu` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option ip-forwarding` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option ipv6-only-preferred` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option name-server` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option ntp-server` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option pop-server` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option server-identifier` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option smtp-server` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option static-route <v>` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option static-route <v> next-hop` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option tftp-server-name` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option time-offset` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option time-server` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option time-zone` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option vendor-option ubiquiti unifi-controller` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option wins-server` (2 places)
- `service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option wpad-url` (2 places)
- `service dhcpv6-relay disable`
- `service dhcpv6-relay listen-interface <v>`
- `service dhcpv6-relay listen-interface <v> address`
- `service dhcpv6-relay max-hop-count`
- `service dhcpv6-relay upstream-interface <v>`
- `service dhcpv6-relay upstream-interface <v> address`
- `service dhcpv6-relay use-interface-id-option`
- `service dhcpv6-server disable` (2 places)
- `service dhcpv6-server disable-route-autoinstall` (2 places)
- `service dhcpv6-server global-parameters name-server` (2 places)
- `service dhcpv6-server listen-interface`
- `service dhcpv6-server log-level` (2 places)
- `service dhcpv6-server preference`
- `service dhcpv6-server shared-network-name <v> disable` (2 places)
- `service dhcpv6-server shared-network-name <v> interface`
- `service dhcpv6-server shared-network-name <v> option capwap-controller` (2 places)
- `service dhcpv6-server shared-network-name <v> option domain-search` (2 places)
- `service dhcpv6-server shared-network-name <v> option info-refresh-time` (2 places)
- `service dhcpv6-server shared-network-name <v> option nis-domain` (2 places)
- `service dhcpv6-server shared-network-name <v> option nis-server` (2 places)
- `service dhcpv6-server shared-network-name <v> option nisplus-domain` (2 places)
- `service dhcpv6-server shared-network-name <v> option nisplus-server` (2 places)
- `service dhcpv6-server shared-network-name <v> option sip-server` (2 places)
- `service dhcpv6-server shared-network-name <v> option sntp-server` (2 places)
- `service dhcpv6-server shared-network-name <v> option time-zone` (2 places)
- `service dhcpv6-server shared-network-name <v> option vendor-option cisco tftp-server` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> interface` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> lease-time default` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> lease-time maximum` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> lease-time minimum` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> option captive-portal` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> option capwap-controller` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> option domain-search` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> option info-refresh-time` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> option name-server` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> option nis-domain` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> option nis-server` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> option nisplus-domain` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> option nisplus-server` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> option sip-server` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> option sntp-server` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> option time-zone` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> prefix-delegation prefix <v> excluded-prefix` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> prefix-delegation prefix <v> excluded-prefix-length` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option captive-portal` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option capwap-controller` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option domain-search` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option info-refresh-time` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option name-server` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option nis-domain` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option nis-server` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option nisplus-domain` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option nisplus-server` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option sip-server` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option sntp-server` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option time-zone` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> range <v> option vendor-option cisco tftp-server` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> disable` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> ipv6-prefix`
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option captive-portal` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option capwap-controller` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option domain-search` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option info-refresh-time` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option nis-domain` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option nis-server` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option nisplus-domain` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option nisplus-server` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option sip-server` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option sntp-server` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option time-zone` (2 places)
- `service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option vendor-option cisco tftp-server` (2 places)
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
- `vrf name <v> service dhcp-server client-class <v> hostname value`
- `vrf name <v> service dhcp-server client-class <v> option ntp-server`
- `vrf name <v> service dhcp-server client-class <v> relay-agent-information remote-id`
- `vrf name <v> service dhcp-server client-class <v> vendor-class-id substring value`
- `vrf name <v> service dhcp-server disable`
- `vrf name <v> service dhcp-server dynamic-dns-update forward-domain <v>`
- `vrf name <v> service dhcp-server dynamic-dns-update forward-domain <v> dns-server <v>`
- `vrf name <v> service dhcp-server dynamic-dns-update forward-domain <v> dns-server <v> address`
- `vrf name <v> service dhcp-server dynamic-dns-update forward-domain <v> key-name`
- `vrf name <v> service dhcp-server dynamic-dns-update qualifying-suffix`
- `vrf name <v> service dhcp-server high-availability name`
- `vrf name <v> service dhcp-server high-availability remote`
- `vrf name <v> service dhcp-server high-availability source-address`
- `vrf name <v> service dhcp-server high-availability status`
- `vrf name <v> service dhcp-server shared-network-name <v> authoritative`
- `vrf name <v> service dhcp-server shared-network-name <v> disable`
- `vrf name <v> service dhcp-server shared-network-name <v> dynamic-dns-update replace-client-name`
- `vrf name <v> service dhcp-server shared-network-name <v> option bootfile-name`
- `vrf name <v> service dhcp-server shared-network-name <v> option bootfile-server`
- `vrf name <v> service dhcp-server shared-network-name <v> option captive-portal`
- `vrf name <v> service dhcp-server shared-network-name <v> option default-router`
- `vrf name <v> service dhcp-server shared-network-name <v> option domain-name`
- `vrf name <v> service dhcp-server shared-network-name <v> option domain-search`
- `vrf name <v> service dhcp-server shared-network-name <v> option interface-mtu`
- `vrf name <v> service dhcp-server shared-network-name <v> option name-server`
- `vrf name <v> service dhcp-server shared-network-name <v> option ntp-server`
- `vrf name <v> service dhcp-server shared-network-name <v> option static-route <v>`
- `vrf name <v> service dhcp-server shared-network-name <v> option static-route <v> next-hop`
- `vrf name <v> service dhcp-server shared-network-name <v> option time-offset`
- `vrf name <v> service dhcp-server shared-network-name <v> option time-zone`
- `vrf name <v> service dhcp-server shared-network-name <v> option vendor-option ubiquiti unifi-controller`
- `vrf name <v> service dhcp-server shared-network-name <v> option wpad-url`
- `vrf name <v> service dhcp-server shared-network-name <v> ping-check`
- `vrf name <v> service dhcp-server shared-network-name <v> subnet <v> exclude`
- `vrf name <v> service dhcp-server shared-network-name <v> subnet <v> lease`
- `vrf name <v> service dhcp-server shared-network-name <v> subnet <v> range <v> client-class`
- `vrf name <v> service dhcp-server shared-network-name <v> subnet <v> range <v> option domain-name`
- `vrf name <v> service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> disable`
- `vrf name <v> service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> duid`
- `vrf name <v> service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option bootfile-name`
- `vrf name <v> service dhcp-server shared-network-name <v> subnet <v> static-mapping <v> option default-router`
- `vrf name <v> service dhcpv6-server shared-network-name <v> option captive-portal`
- `vrf name <v> service dhcpv6-server shared-network-name <v> option name-server`
- `vrf name <v> service dhcpv6-server shared-network-name <v> subnet <v> option vendor-option cisco tftp-server`
- `vrf name <v> service dhcpv6-server shared-network-name <v> subnet <v> range <v> prefix`
- `vrf name <v> service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> mac`
- `vrf name <v> service dhcpv6-server shared-network-name <v> subnet <v> static-mapping <v> option name-server`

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

- Left out: `protocols bgp address-family ipv6-labeled-unicast network <v> backdoor`, `protocols bgp address-family ipv6-multicast aggregate-address <v> **`, `vrf name <v> protocols bgp address-family ipv6-labeled-unicast network <v> backdoor`, `vrf name <v> protocols bgp address-family ipv6-multicast aggregate-address <v> **` (10 places). The routing service rejects it for this address family.
- Left out: `protocols isis set-attached-bit`, `vrf name <v> protocols isis set-attached-bit` (2 places). VyOS rejects every commit with it.
- Left out: `protocols ospf area <v> area-type normal`, `vrf name <v> protocols ospf area <v> area-type normal` (2 places). This is the default. The form sets nothing for a normal area.
- Left out: `protocols ospf parameters opaque-lsa`, `vrf name <v> protocols ospf parameters opaque-lsa` (2 places). Another name for `capability opaque`, which all versions have. The page reads both and sets only that one.
- Left out: `protocols ospfv3 area <v> range <v> advertise`, `vrf name <v> protocols ospfv3 area <v> range <v> advertise` (2 places). This is the default. The form only has the opposite.
- Left out: `protocols pim6 interface <v> mld last-member-query-interval`, `protocols pim6 interface <v> mld max-response-time` (2 places). VyOS fails with an error in every commit that sets it.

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
- No page yet: `policy route <v> rule <v> time monthdays`, `policy route <v> rule <v> time utc`, `policy route6 <v> rule <v> time monthdays`, `policy route6 <v> rule <v> time utc` (4 places). The days of a month and UTC times are only in the Config Tree.

</details>

<details>

<summary>Service: 0 undecided</summary>

With a reason:

- Left out: `service dhcp-server shared-network-name <v> subnet <v> range <v> option bootfile-name`, `service dhcp-server shared-network-name <v> subnet <v> range <v> option bootfile-server`, `vrf name <v> service dhcp-server shared-network-name <v> subnet <v> range <v> option bootfile-name`, `vrf name <v> service dhcp-server shared-network-name <v> subnet <v> range <v> option bootfile-server` (4 places). VyOS rejects it for a range. The form has it for the subnet, the network and client classes.
- Left out: `service snmp v3 * <v> * encrypted-password` (4 places). VyOS writes the hash itself. The form takes the password.
- No page yet: `service pppoe-server interface <v> vpp-cp` (1 place). VyOS 2025.11 has this option of the PPPoE server, newer versions do not.
- No page yet: `service salt-minion **` (6 places). The Salt minion has no page. VyOS 2026.11 has removed it.

</details>

<details>

<summary>System: 0 undecided</summary>

With a reason:

- Left out: `system login user <v> authentication encrypted-password` (1 place). VyOS writes the hash itself. The form takes the password.

</details>

<details>

<summary>VPP: 0 undecided</summary>

With a reason:

- No page yet: `vpp **` (186 places). Until 2026.02, VyOS had an early VPP with its options in other places. The pages of VPP are hidden there.

</details>
