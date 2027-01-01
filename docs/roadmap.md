# Roadmap

## Goal

Everything someone manages day to day has a page of its own. The Config
Tree stays for the rest: it can edit the whole configuration, including
what is new in VyOS.

## What has a page

The areas are named as in the menu. "Only in the Config Tree" lists what
VyOS can do but the pages can't. A page keeps such options when it changes
an entry. If the router's version lacks an option, its page or field is hidden, see
[architecture.md](architecture.md#the-options-that-the-router-has). [vyos-parity.md](vyos-parity.md) shows how many options of each
tested version have a page, and names those that don't. All that have one are
in [covered.txt](../e2e/parity/covered.txt).

| Area | Pages | Only in the Config Tree |
|---|---|---|
| Interfaces | Live State, Neighbors with fixed ARP entries and neighbor proxy, Ethernet, Bonding, Bridge, WireGuard, OpenVPN, PPPoE, VRFs, with VLANs, also in VLANs (QinQ); under More: tunnels, VTI, dummy, loopback, VXLAN, GENEVE, L2TPv3, MACsec, pseudo-Ethernet, virtual Ethernet, input, Wi-Fi, mobile connections, SSTP client | - |
| Protocols | Live Routes, Static Routes, Failover, BGP (Neighbors, Peer Groups, Networks, Settings) with EVPN, VPNs and all other address families, OSPF and OSPFv3, each also for a VRF; under More: BFD, RIP, RIPng, IS-IS (also for a VRF), OpenFabric, Babel, IGMP proxy, PIM for IPv4 and IPv6 with static multicast routes, RPKI (also for a VRF), MPLS with LDP, segment routing (SRv6 and segment lists), traffic engineering | - (VyOS ships no EIGRP) |
| Load Balancing | WAN, HAProxy | - |
| QoS | Policies, Interfaces, Match Groups | - |
| High Availability | VRRP, Virtual Servers, Conntrack-sync | - |
| Firewall | Zones, Rulesets, also for bridges and before connection tracking (`raw`), Groups, Global Options, Flowtables | a jump as the default action of the `raw` rulesets |
| NAT | Source, Destination, Static, NAT66, NAT64, CGNAT, Translations | a redirect to the same port of the router |
| VPN | IPsec Crypto Groups, IPsec Site-to-Site, IPsec Remote Access, IPsec Settings, DMVPN, L2TP, PPTP, SSTP, OpenConnect, state of WireGuard and OpenVPN, files for OpenVPN clients and profiles for the IPsec clients of Apple devices and Windows | - |
| Policy | Prefix Lists, Lists (AS paths, communities and access lists), Route Maps, Local Route, Policy Routes | days of the month and UTC times of policy routes |
| PKI | Certificate Authorities with revocation lists, Certificates (also with ACME, with a download of certificate and key), Key Material (also for OpenSSH and OpenVPN), all but DH parameters can be generated, Defaults | - |
| Service | DHCP server (also for a VRF, with client classes, updates of a DNS server and high availability), relay and leases, DHCPv6 server (also for a VRF), relay and leases, router advertisements, NDP proxy, DNS forwarding with own records, Dynamic DNS, mDNS repeater, HTTPS API, SSH, console server, LLDP, SNMP, monitoring (Prometheus with the Blackbox exporter and VPP, Telegraf, Zabbix, network events, OWAMP and TWAMP servers), Suricata, config sync, web proxy with URL filter, stunnel, NTP, TFTP server, broadcast relay, event handler, PPPoE server, IPoE server | Salt minion (VyOS 2026.11 has removed it) |
| Container | Containers, Networks, Registries, Images | - |
| System | General, Hardware, Users (also with one-time codes), Syslog, History, Backup, Power, Images, Upgrades; under More: scheduled tasks, commit archive, login options, RADIUS and TACACS+, system options, connection tracking, traffic export (NetFlow and sFlow), IP options with those of the routing service, the VPP dataplane with its interfaces, NAT44, CGNAT, ACLs, IPFIX and sFlow (needs VyOS 2026.03 or newer) | VPP of older versions of VyOS |
| Diagnostics | Ping, Traceroute, Connections, Processes | - |
| Logs, Files | logs of the router and its containers, `/config` and `/var/log` (read-only) | - |

## Next

Not decided. Candidates are the services in the table above.

## Out of scope for now

- Different rights for different users. Everyone who can sign in has full
  access, also VyOS users with an `operator` group.
- Sign-in for RADIUS and TACACS+ users: they have no password on the router
  to check against, see [security.md](security.md#why-not-vyos-login-credentials).
- A record of who changed what. All changes reach VyOS with the same API key.
- Signing certificate requests that were made elsewhere.
- DNS lookups: the REST API can't run them, see
  [architecture.md](architecture.md#why-rest-only-no-ssh-no-graphql).
- arm64 images: VyOS only runs on amd64.
